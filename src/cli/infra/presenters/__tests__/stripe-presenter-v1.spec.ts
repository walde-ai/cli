import { afterEach, describe, expect, it, vi } from 'vitest';
import { WaldeStripeError } from '@walde.ai/sdk';
import type { StripeConnection } from '@walde.ai/sdk';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { StripePresenterV1, stripeConnectionWords, stripeStatusRows } from '@/cli/infra/presenters/stripe-presenter-v1';

/** What `walde stripe` prints and asks (spec issues/2026-12-23-stripe-connector, spec-01). */

const ACCOUNT: StripeConnection = {
  id: 'acct_1-test', accountId: 'acct_1', mode: 'test', method: 'keys', name: 'Panificio Borvano', keyEnding: '9Hx2', state: 'active', problems: [], usedBy: [], lastEventAt: '',
};

function setUp() {
  const written: string[] = [];
  const errors: string[] = [];
  const prompt = { text: vi.fn(async () => 'pk'), password: vi.fn(async () => 'sk'), confirm: vi.fn(async () => true), select: vi.fn() };
  const io = { prompt: prompt as unknown as IPromptComponent, write: (text: string) => { written.push(text); }, writeError: (text: string) => { errors.push(text); } };
  return { presenter: new StripePresenterV1(io), prompt, written, errors };
}

const plain = (lines: readonly string[]): string => lines.join('').replace(/\u001b\[[0-9;]*m/g, '');

afterEach(() => { process.exitCode = undefined; });

describe('StripePresenterV1', () => {
  it('prints one line for each stage, in columns', () => {
    const forno = { ...ACCOUNT, name: 'Forno', mode: 'live' as const, problems: ['charges-disabled' as const] };
    expect(stripeStatusRows([
      { stage: 'prod', connection: forno, receivers: [] },
      { stage: 'staging', connection: null, receivers: [] },
      { stage: 'dev', connection: ACCOUNT, receivers: ['fulfil-order'] },
    ])).toEqual([
      'prod      Forno               live   can\'t take payments yet',
      'staging   no account',
      'dev       Panificio Borvano   test   connected',
    ]);
    expect(stripeStatusRows([{ stage: 'dev', connection: null, receivers: [] }])).toEqual(['dev   no account']);
  });

  it('says of a refused key that it is refused, whatever else is wrong', () => {
    expect(stripeConnectionWords({ state: 'key-refused', problems: ['charges-disabled'] })).toBe('key refused');
    expect(stripeConnectionWords({ state: 'connecting', problems: [] })).toBe('not connected yet');
  });

  it('hides the secret key while it is typed, and asks before real cards', async () => {
    const { presenter, prompt } = setUp();
    await presenter.promptSecretKey();
    await presenter.promptPublishableKey();
    await presenter.confirmLive('prod');
    expect(prompt.password).toHaveBeenCalledWith('Secret or restricted key:');
    expect(prompt.text).toHaveBeenCalledWith('Publishable key:');
    expect(prompt.confirm).toHaveBeenCalledWith('prod will charge real cards. Continue?', false, { skipFlag: '--yes' });
  });

  it('says what happened', () => {
    const { presenter, written, errors } = setUp();
    presenter.presentConnected(ACCOUNT);
    presenter.presentUsed({ stage: 'dev', connection: ACCOUNT });
    presenter.presentReleased({ stage: 'dev' });
    presenter.presentError(new WaldeStripeError('unavailable', 'Stripe did not answer'));
    expect(plain(written)).toBe('Panificio Borvano connected (test).\ndev uses Panificio Borvano (test).\ndev uses no Stripe account.\n');
    expect(plain(errors)).toBe('Error: Stripe did not answer\n');
    expect(process.exitCode).toBe(1);
  });
});
