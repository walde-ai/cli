import { Credentials, err, type CredentialsFailure, type CredentialsFailureCode, type CredentialsProvider } from '@walde.ai/sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ICredentialsPresenterV1 } from '@/cli/domain/ports/presenters/i-credentials-presenter-v1';
import { ReportCredentialsFailure } from '../report-credentials-failure';

const SIGNED_IN: CredentialsProvider = { retrieve: async () => new Credentials('a', 'r', 'i'), save: vi.fn() };

function failure(text: string, code: CredentialsFailureCode): CredentialsFailure {
  return Object.assign(err(text), { code }) as CredentialsFailure;
}

describe('ReportCredentialsFailure', () => {
  const presenter = { displayNoCredentials: vi.fn(), displaySignInOver: vi.fn(), displayNotRenewed: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function report(reported: CredentialsFailure): Promise<void> {
    await new ReportCredentialsFailure(SIGNED_IN, presenter as unknown as ICredentialsPresenterV1).execute({ failure: reported, stage: 'beta' });
  }

  it('knows the end of a sign-in by the code, whatever the text says', async () => {
    await report(failure('The refresh token is worth nothing now', 'refresh-token-refused'));
    expect(presenter.displaySignInOver.mock.calls).toEqual([['walde login --stage beta']]);
    expect(presenter.displayNotRenewed).not.toHaveBeenCalled();
  });

  it('advises no new sign-in for another code, whatever the text says', async () => {
    await report(failure('Refresh token has expired', 'other'));
    expect(presenter.displayNotRenewed.mock.calls).toEqual([['Refresh token has expired']]);
    expect(presenter.displaySignInOver).not.toHaveBeenCalled();
  });
});
