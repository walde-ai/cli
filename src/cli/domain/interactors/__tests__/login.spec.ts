import { describe, expect, it, vi } from 'vitest';

import { Credentials } from '@/cli/domain/entities/credentials';
import { UnsupportedChallengeError, UserError } from '@/cli/domain/exceptions';
import type { AuthCallbacks, AuthProvider } from '@/cli/domain/ports/out/auth-provider';
import { AuthErrorCode, AuthSuccess, type IAuthPresenter } from '@/cli/domain/ports/presenters/i-auth-presenter';
import type { CredentialsRepo } from '@/cli/domain/ports/in/credentials-repo';
import { Login, NEW_PASSWORD_REQUIRED_MESSAGE, TEMPORARY_PASSWORD_EXPIRED_MESSAGE } from '../Login';

const TOKENS = new Credentials('access', 'refresh', 'id');

function makePresenter() {
  return {
    requestUser: vi.fn(async () => 'prompted@example.com'),
    requestPassword: vi.fn(async () => 'prompted-password'),
    requestNewPassword: vi.fn(async () => 'Prompted-new1'),
    start: vi.fn(),
    stop: vi.fn(),
    succeed: vi.fn(),
    fail: vi.fn(),
  } satisfies IAuthPresenter;
}

function makeRepo(save: () => Promise<void> = async () => undefined) {
  return { save: vi.fn(save), retrieve: vi.fn() } as unknown as CredentialsRepo & { save: ReturnType<typeof vi.fn> };
}

/** A provider whose first step and password-change step are scripted by the test. */
function provider(script: {
  first: (callbacks: AuthCallbacks) => void;
  afterNewPassword?: (callbacks: AuthCallbacks, newPassword: string) => void;
}) {
  const newPasswords: string[] = [];
  const auth: AuthProvider = {
    authenticate: vi.fn(async (_user: string, _password: string, callbacks: AuthCallbacks) => {
      script.first({
        ...callbacks,
        onNewPasswordRequired: () =>
          callbacks.onNewPasswordRequired((newPassword) => {
            newPasswords.push(newPassword);
            script.afterNewPassword?.(callbacks, newPassword);
          }),
      });
    }),
  };
  return { auth, newPasswords };
}

const askNewPassword = (callbacks: AuthCallbacks) => callbacks.onNewPasswordRequired(() => undefined);
const succeed = (callbacks: AuthCallbacks) => callbacks.onSuccess(TOKENS);

function cognitoError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

describe('Login', () => {
  it('answers the new-password challenge from stdin with no prompt and reports PASSWORD_CHANGED', async () => {
    const presenter = makePresenter();
    const repo = makeRepo();
    const { auth, newPasswords } = provider({ first: askNewPassword, afterNewPassword: succeed });

    const credentials = await new Login(auth, presenter, repo).execute('ada@example.com', {
      kind: 'passwords-stdin',
      password: 'Temp0rary',
      newPassword: 'Definit1ve',
    });

    expect(credentials).toBe(TOKENS);
    expect(auth.authenticate).toHaveBeenCalledWith('ada@example.com', 'Temp0rary', expect.anything());
    expect(newPasswords).toEqual(['Definit1ve']);
    expect(presenter.requestPassword).not.toHaveBeenCalled();
    expect(presenter.requestNewPassword).not.toHaveBeenCalled();
    expect(repo.save).toHaveBeenCalledWith(TOKENS);
    expect(presenter.succeed).toHaveBeenCalledWith(AuthSuccess.PASSWORD_CHANGED);
  });

  it('under --password-stdin alone, refuses the challenge with the remedy and no prompt', async () => {
    const presenter = makePresenter();
    const repo = makeRepo();
    const { auth, newPasswords } = provider({ first: askNewPassword, afterNewPassword: succeed });

    const failure = new Login(auth, presenter, repo).execute('ada@example.com', { kind: 'password-stdin', password: 'Temp0rary' });

    await expect(failure).rejects.toThrow(NEW_PASSWORD_REQUIRED_MESSAGE);
    await expect(failure).rejects.toBeInstanceOf(UserError);
    expect(presenter.requestNewPassword).not.toHaveBeenCalled();
    expect(presenter.fail).not.toHaveBeenCalled();
    expect(presenter.stop).toHaveBeenCalled();
    expect(newPasswords).toEqual([]);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('reports NEW_PASSWORD_NOT_NEEDED when a new password was offered and Cognito did not ask', async () => {
    const presenter = makePresenter();
    const { auth, newPasswords } = provider({ first: succeed });

    await new Login(auth, presenter, makeRepo()).execute('ada@example.com', {
      kind: 'passwords-stdin',
      password: 'Definit1ve',
      newPassword: 'Unused-new1',
    });

    expect(newPasswords).toEqual([]);
    expect(presenter.succeed).toHaveBeenCalledWith(AuthSuccess.NEW_PASSWORD_NOT_NEEDED);
  });

  it('reports SIGNED_IN for a sign-in that needed no new password', async () => {
    const presenter = makePresenter();
    await new Login(provider({ first: succeed }).auth, presenter, makeRepo()).execute('ada@example.com', {
      kind: 'password-stdin',
      password: 'Definit1ve',
    });
    expect(presenter.succeed).toHaveBeenCalledWith(AuthSuccess.SIGNED_IN);
  });

  it('on the prompted path, asks for both passwords and reports PASSWORD_CHANGED', async () => {
    const presenter = makePresenter();
    const { auth, newPasswords } = provider({ first: askNewPassword, afterNewPassword: succeed });

    await new Login(auth, presenter, makeRepo()).execute();

    expect(presenter.requestUser).toHaveBeenCalled();
    expect(auth.authenticate).toHaveBeenCalledWith('prompted@example.com', 'prompted-password', expect.anything());
    expect(newPasswords).toEqual(['Prompted-new1']);
    expect(presenter.succeed).toHaveBeenCalledWith(AuthSuccess.PASSWORD_CHANGED);
  });

  it("rethrows Cognito's refusal of the new password untouched, without presenter.fail", async () => {
    const presenter = makePresenter();
    const repo = makeRepo();
    const refusal = cognitoError('InvalidPasswordException', 'Password does not conform to policy: Password must have uppercase characters');
    const { auth } = provider({ first: askNewPassword, afterNewPassword: (callbacks) => callbacks.onFailure(refusal) });

    await expect(
      new Login(auth, presenter, repo).execute('ada@example.com', { kind: 'passwords-stdin', password: 'Temp0rary', newPassword: 'weak' }),
    ).rejects.toBe(refusal);
    expect(presenter.fail).not.toHaveBeenCalled();
    expect(presenter.stop).toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('rethrows an unsupported challenge of either step as an UnsupportedChallengeError, without presenter.fail', async () => {
    const first = makePresenter();
    await expect(
      new Login(provider({ first: (c) => c.onFailure(new UnsupportedChallengeError('TOTP MFA')) }).auth, first, makeRepo()).execute(
        'ada@example.com',
        { kind: 'password-stdin', password: 'pw' },
      ),
    ).rejects.toThrow('The account asks for TOTP MFA, which walde login does not support. Contact Walde support.');
    expect(first.fail).not.toHaveBeenCalled();

    const second = makePresenter();
    const failure = new Login(
      provider({ first: askNewPassword, afterNewPassword: (c) => c.onFailure(new UnsupportedChallengeError('MFA setup')) }).auth,
      second,
      makeRepo(),
    ).execute('ada@example.com', { kind: 'passwords-stdin', password: 'pw', newPassword: 'New-passw0rd' });
    await expect(failure).rejects.toBeInstanceOf(UnsupportedChallengeError);
    expect(second.fail).not.toHaveBeenCalled();
  });

  it('after the password change, a failed save rejects with the message that names the new password', async () => {
    const presenter = makePresenter();
    const repo = makeRepo(async () => {
      throw new Error('EACCES: permission denied');
    });
    const { auth } = provider({ first: askNewPassword, afterNewPassword: succeed });

    const failure = new Login(auth, presenter, repo).execute('ada@example.com', {
      kind: 'passwords-stdin',
      password: 'Temp0rary',
      newPassword: 'Definit1ve',
    });

    await expect(failure).rejects.toThrow(
      'Password changed, but saving the credentials failed: EACCES: permission denied. Sign in again with the new password.',
    );
    await expect(failure).rejects.toBeInstanceOf(UserError);
    expect(presenter.fail).not.toHaveBeenCalled();
    expect(presenter.succeed).not.toHaveBeenCalled();
  });

  it('without a password change, a failed save is reported as a generic failure', async () => {
    const presenter = makePresenter();
    const cause = new Error('EACCES: permission denied');
    const repo = makeRepo(async () => {
      throw cause;
    });

    await expect(
      new Login(provider({ first: succeed }).auth, presenter, repo).execute('ada@example.com', { kind: 'password-stdin', password: 'pw' }),
    ).rejects.toBe(cause);
    expect(presenter.fail).toHaveBeenCalledWith(AuthErrorCode.GENERIC_ERROR);
  });

  it('reports a wrong password through the presenter, as before', async () => {
    const presenter = makePresenter();
    const wrong = cognitoError('NotAuthorizedException', 'Incorrect username or password.');

    await expect(
      new Login(provider({ first: (c) => c.onFailure(wrong) }).auth, presenter, makeRepo()).execute('ada@example.com', {
        kind: 'password-stdin',
        password: 'pw',
      }),
    ).rejects.toBe(wrong);
    expect(presenter.fail).toHaveBeenCalledWith(AuthErrorCode.INVALID_USER_OR_PASSWORD, wrong);
  });

  it('tells an expired temporary password apart from a wrong one, on every input path', async () => {
    const expired = cognitoError('NotAuthorizedException', 'Temporary password has expired and must be reset by an administrator.');
    const inputs = [
      { kind: 'prompts' as const },
      { kind: 'password-stdin' as const, password: 'Temp0rary' },
      { kind: 'passwords-stdin' as const, password: 'Temp0rary', newPassword: 'Definit1ve' },
    ];
    for (const secrets of inputs) {
      const presenter = makePresenter();
      const failure = new Login(provider({ first: (c) => c.onFailure(expired) }).auth, presenter, makeRepo()).execute(
        'ada@example.com',
        secrets,
      );
      await expect(failure).rejects.toThrow(TEMPORARY_PASSWORD_EXPIRED_MESSAGE);
      await expect(failure).rejects.toBeInstanceOf(UserError);
      expect(presenter.fail).not.toHaveBeenCalled();
      expect(presenter.stop).toHaveBeenCalled();
    }
  });
});
