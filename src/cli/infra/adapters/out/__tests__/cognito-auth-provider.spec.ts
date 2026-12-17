import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UnsupportedChallengeError } from '@/cli/domain/exceptions';
import type { AuthCallbacks } from '@/cli/domain/ports/out/auth-provider';

/*
 * The Cognito library is replaced by a fake whose CognitoUser keeps the
 * callback objects it receives, so each test can fire any callback of the
 * first step (authenticateUser) and of the password change
 * (completeNewPasswordChallenge).
 */
const captured = vi.hoisted(() => ({
  first: undefined as Record<string, (...args: unknown[]) => void> | undefined,
  second: undefined as Record<string, (...args: unknown[]) => void> | undefined,
  newPassword: undefined as string | undefined,
}));

vi.mock('amazon-cognito-identity-js', () => ({
  CognitoUserPool: class {},
  AuthenticationDetails: class {},
  CognitoUser: class {
    authenticateUser(_details: unknown, callbacks: Record<string, (...args: unknown[]) => void>) {
      captured.first = callbacks;
    }
    completeNewPasswordChallenge(newPassword: string, _attributes: unknown, callbacks: Record<string, (...args: unknown[]) => void>) {
      captured.newPassword = newPassword;
      captured.second = callbacks;
    }
  },
}));

const { CognitoAuthProvider } = await import('@/cli/infra/adapters/out/cognito-auth-provider');

const CHALLENGES: Array<[string, string]> = [
  ['mfaRequired', 'SMS MFA'],
  ['totpRequired', 'TOTP MFA'],
  ['selectMFAType', 'MFA type selection'],
  ['mfaSetup', 'MFA setup'],
  ['customChallenge', 'custom authentication'],
];

function session(prefix: string) {
  return {
    getAccessToken: () => ({ getJwtToken: () => `${prefix}-access` }),
    getRefreshToken: () => ({ getToken: () => `${prefix}-refresh` }),
    getIdToken: () => ({ getJwtToken: () => `${prefix}-id` }),
  };
}

async function start() {
  const callbacks: AuthCallbacks = { onSuccess: vi.fn(), onFailure: vi.fn(), onNewPasswordRequired: vi.fn() };
  await new CognitoAuthProvider({ userPoolId: 'eu-central-1_Pool', clientId: 'client' } as never).authenticate('ada@example.com', 'pw', callbacks);
  return callbacks;
}

async function startPasswordChange() {
  const callbacks = await start();
  captured.first!.newPasswordRequired!({}, []);
  const setNewPassword = vi.mocked(callbacks.onNewPasswordRequired).mock.calls[0]![0];
  setNewPassword('Definit1ve');
  return callbacks;
}

describe('CognitoAuthProvider', () => {
  beforeEach(() => {
    captured.first = undefined;
    captured.second = undefined;
    captured.newPassword = undefined;
  });

  it.each(CHALLENGES)('refuses %s in the first step as an UnsupportedChallengeError', async (callback, kind) => {
    const callbacks = await start();
    captured.first![callback]!('CHALLENGE', {});
    const error = vi.mocked(callbacks.onFailure).mock.calls[0]![0];
    expect(error).toBeInstanceOf(UnsupportedChallengeError);
    expect(error.message).toBe(`The account asks for ${kind}, which walde login does not support. Contact Walde support.`);
  });

  it.each(CHALLENGES)('refuses %s after the password change as an UnsupportedChallengeError', async (callback, kind) => {
    const callbacks = await startPasswordChange();
    expect(captured.newPassword).toBe('Definit1ve');
    captured.second![callback]!('CHALLENGE', {});
    const error = vi.mocked(callbacks.onFailure).mock.calls[0]![0];
    expect(error).toBeInstanceOf(UnsupportedChallengeError);
    expect(error.message).toBe(`The account asks for ${kind}, which walde login does not support. Contact Walde support.`);
  });

  it('hands the tokens of either step to onSuccess, and their errors to onFailure', async () => {
    const first = await start();
    captured.first!.onSuccess!(session('first'));
    expect(first.onSuccess).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'first-access', refreshToken: 'first-refresh', idToken: 'first-id' }));

    const second = await startPasswordChange();
    captured.second!.onSuccess!(session('second'));
    expect(second.onSuccess).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'second-access', idToken: 'second-id' }));
    const refusal = new Error('Password does not conform to policy');
    captured.second!.onFailure!(refusal);
    expect(second.onFailure).toHaveBeenCalledWith(refusal);
  });
});
