import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthSuccess } from '@/cli/domain/ports/presenters/i-auth-presenter';
import { AuthPresenterV1 } from '@/cli/infra/presenters/auth-presenter-v1';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';

function printed(success: AuthSuccess): string[] {
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const spinner = { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
  new AuthPresenterV1(spinner, { text: vi.fn(), select: vi.fn(), confirm: vi.fn(), password: vi.fn() }, DefaultPresenterConfig).succeed(success);
  expect(spinner.stop).toHaveBeenCalled();
  // Strip chalk's colour codes: the words are the contract.
  return log.mock.calls.map((call) => String(call[0]).replace(/\u001b\[[0-9;]*m/g, ''));
}

describe('AuthPresenterV1 succeed', () => {
  afterEach(() => vi.restoreAllMocks());

  it('prints one line for a sign-in', () => {
    expect(printed(AuthSuccess.SIGNED_IN)).toEqual(['Authentication successful']);
  });

  it('says the password changed before the sign-in line', () => {
    expect(printed(AuthSuccess.PASSWORD_CHANGED)).toEqual(['Password changed', 'Authentication successful']);
  });

  it('says no password change was needed when a new password was offered and not asked for', () => {
    expect(printed(AuthSuccess.NEW_PASSWORD_NOT_NEEDED)).toEqual(['No password change was needed', 'Authentication successful']);
  });
});
