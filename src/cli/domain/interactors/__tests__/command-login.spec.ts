import { describe, expect, it, vi } from 'vitest';

import { Credentials } from '@/cli/domain/entities/credentials';
import { UserError } from '@/cli/domain/exceptions';
import type { AuthCallbacks, AuthProvider } from '@/cli/domain/ports/out/auth-provider';
import { AuthSuccess, type IAuthPresenter } from '@/cli/domain/ports/presenters/i-auth-presenter';
import { CommandLogin } from '../command-login';

function makePresenter(): IAuthPresenter {
  return {
    requestUser: vi.fn(async () => 'prompted@example.com'),
    requestPassword: vi.fn(async () => 'prompted-password'),
    requestNewPassword: vi.fn(async () => 'new-password'),
    start: vi.fn(),
    stop: vi.fn(),
    succeed: vi.fn(),
    fail: vi.fn(),
  } as unknown as IAuthPresenter;
}

function challengingProvider(): AuthProvider & { calls: Array<[string, string]>; newPasswords: string[] } {
  const calls: Array<[string, string]> = [];
  const newPasswords: string[] = [];
  return {
    calls,
    newPasswords,
    authenticate: vi.fn(async (user: string, password: string, callbacks: AuthCallbacks) => {
      calls.push([user, password]);
      callbacks.onNewPasswordRequired((newPassword) => {
        newPasswords.push(newPassword);
        callbacks.onSuccess(new Credentials('access', 'refresh', 'id'));
      });
    }),
  };
}

function succeedingProvider(): AuthProvider & { calls: Array<[string, string]> } {
  const calls: Array<[string, string]> = [];
  return {
    calls,
    authenticate: vi.fn(async (user: string, password: string, callbacks: AuthCallbacks) => {
      calls.push([user, password]);
      callbacks.onSuccess(new Credentials('access', 'refresh', 'id'));
    }),
  };
}

const repo = { save: vi.fn(async () => undefined), load: vi.fn() } as never;
const pipedStdin = (content: string) => ({ isTTY: () => false, readAll: vi.fn(async () => content) });

describe('CommandLogin', () => {
  it('--password-stdin reads the password from stdin without prompting, dropping one trailing newline', async () => {
    const provider = succeedingProvider();
    const presenter = makePresenter();

    await new CommandLogin(provider, presenter, repo, pipedStdin('s3cret pass\n')).execute('ada@example.com', {
      passwordStdin: true,
    });

    expect(provider.calls).toEqual([['ada@example.com', 's3cret pass']]);
    expect(presenter.requestPassword).not.toHaveBeenCalled();
    expect(presenter.succeed).toHaveBeenCalled();
  });

  it('--password-stdin refuses without --user, on a terminal, and with an empty stdin', async () => {
    const provider = succeedingProvider();
    await expect(
      new CommandLogin(provider, makePresenter(), repo, pipedStdin('pw')).execute(undefined, { passwordStdin: true }),
    ).rejects.toThrow('--password-stdin needs the user: pass --user <email>.');
    await expect(
      new CommandLogin(provider, makePresenter(), repo, { isTTY: () => true, readAll: vi.fn() }).execute('a@b.c', {
        passwordStdin: true,
      }),
    ).rejects.toBeInstanceOf(UserError);
    await expect(
      new CommandLogin(provider, makePresenter(), repo, pipedStdin('\n')).execute('a@b.c', { passwordStdin: true }),
    ).rejects.toThrow('--password-stdin received an empty password on stdin.');
    expect(provider.calls).toEqual([]);
  });

  it('without --password-stdin, prompts for the password', async () => {
    const provider = succeedingProvider();
    const presenter = makePresenter();
    await new CommandLogin(provider, presenter, repo, pipedStdin('unused')).execute('ada@example.com');
    expect(provider.calls).toEqual([['ada@example.com', 'prompted-password']]);
  });

  it('fails instead of waiting behind the spinner when the provider throws before any callback', async () => {
    const presenter = makePresenter();
    const provider: AuthProvider = {
      authenticate: vi.fn(async () => {
        throw new Error('Invalid UserPoolId format.');
      }),
    };

    await expect(
      new CommandLogin(provider, presenter, repo, pipedStdin('pw\n')).execute('ada@example.com', { passwordStdin: true }),
    ).rejects.toThrow('Invalid UserPoolId format.');
    expect(presenter.fail).toHaveBeenCalled();
  });

  it('refuses --new-password-stdin without --password-stdin first, then a missing --user, then a terminal', async () => {
    const provider = succeedingProvider();
    const readAll = vi.fn(async () => 'pw\nnew');
    await expect(
      new CommandLogin(provider, makePresenter(), repo, { isTTY: () => true, readAll }).execute(undefined, { newPasswordStdin: true }),
    ).rejects.toThrow('--new-password-stdin reads both passwords from stdin, so it needs --password-stdin.');
    await expect(
      new CommandLogin(provider, makePresenter(), repo, { isTTY: () => true, readAll }).execute(undefined, {
        passwordStdin: true,
        newPasswordStdin: true,
      }),
    ).rejects.toThrow('--password-stdin needs the user: pass --user <email>.');
    await expect(
      new CommandLogin(provider, makePresenter(), repo, { isTTY: () => true, readAll }).execute('a@b.c', {
        passwordStdin: true,
        newPasswordStdin: true,
      }),
    ).rejects.toThrow(/^--password-stdin reads the password from stdin, which is a terminal/);
    expect(readAll).not.toHaveBeenCalled();
    expect(provider.calls).toEqual([]);
  });

  it('refuses a second line without --new-password-stdin before any sign-in', async () => {
    const provider = succeedingProvider();
    await expect(
      new CommandLogin(provider, makePresenter(), repo, pipedStdin('pw\nnew\n')).execute('a@b.c', { passwordStdin: true }),
    ).rejects.toThrow('--password-stdin received a second line. Pass --new-password-stdin to set it as the new password, or pipe the password only.');
    expect(provider.calls).toEqual([]);
  });

  it('--new-password-stdin hands both lines to the sign-in, with no prompt', async () => {
    const provider = challengingProvider();
    const presenter = makePresenter();
    await new CommandLogin(provider, presenter, repo, pipedStdin('Temp0rary\nDefinit1ve\n')).execute('ada@example.com', {
      passwordStdin: true,
      newPasswordStdin: true,
    });
    expect(provider.calls).toEqual([['ada@example.com', 'Temp0rary']]);
    expect(provider.newPasswords).toEqual(['Definit1ve']);
    expect(presenter.requestPassword).not.toHaveBeenCalled();
    expect(presenter.requestNewPassword).not.toHaveBeenCalled();
    expect(presenter.succeed).toHaveBeenCalledWith(AuthSuccess.PASSWORD_CHANGED);
  });
});
