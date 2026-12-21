import { describe, expect, it } from 'vitest';
import type { AutoTopUp } from '@walde.ai/sdk';

import { AutoTopUpRefusal } from '@/cli/domain/interactors/command-billing-auto-top-up';
import { BillingPresenterV1, formatAutoTopUp, formatAutoTopUpOn } from '@/cli/infra/presenters/billing-presenter-v1';

/** The console blocks of `walde billing auto-top-up` (spec issues/2026-12-19-stripe-billing, spec-03). */

const HUB = 'https://hub.walde.ai/settings/billing';
const SETTINGS = { thresholdMicroCredits: 1000000, amountCredits: 5, monthlyLimitEurcent: 61500 };
const read = (state: AutoTopUp['state']): AutoTopUp => ({ settings: SETTINGS, minimumThresholdMicroCredits: 1000000, state });

describe('formatAutoTopUp', () => {
  it('prints the on block', () => {
    expect(formatAutoTopUp(read({ status: 'on' }), HUB)).toBe([
      'Auto top-up    On',
      'Below          1 credit',
      'Buy            5 credits',
      'Monthly limit  615.00 EUR',
    ].join('\n'));
  });

  it('prints the first line of every other state', () => {
    const first = (state: AutoTopUp['state']) => formatAutoTopUp(read(state), HUB).split('\n')[0];
    expect(first({ status: 'off' })).toBe('Auto top-up    Off');
    expect(first({ status: 'failed', reason: 'expired-card', totalEurcent: 30750, failedAt: '2027-01-12T09:14:03.000Z' })).toBe('Auto top-up    Off (Your card expired.)');
    expect(first({ status: 'capped', pausedUntil: '2027-02-01T00:00:00.000Z' })).toBe('Auto top-up    Paused until 1 Feb 2027');
  });

  it('adds the confirmation line while waiting', () => {
    const lines = formatAutoTopUp(read({ status: 'waiting', totalEurcent: 30750, clientSecret: 'pi_secret', paymentMethod: 'pm_1' }), HUB).split('\n');
    expect(lines[0]).toBe('Auto top-up    Waiting');
    expect(lines).toHaveLength(5);
    expect(lines[4]).toBe(`Confirm your top-up of 307.50 EUR: ${HUB}`);
  });

  it('prints the set confirmation', () => {
    expect(formatAutoTopUpOn(SETTINGS)).toBe('Auto top-up is on: below 1 credit, buy 5, up to 615.00 EUR a month.');
  });

  it('prints a refusal as the hub sentence alone on stderr', () => {
    const errors: string[] = [];
    const out: string[] = [];
    const presenter = new BillingPresenterV1({ write: (text) => out.push(text), writeError: (text) => errors.push(text) });
    presenter.presentError(new AutoTopUpRefusal('Minimum 1 credit'), HUB);
    presenter.presentAutoTopUpOff();
    expect(errors).toEqual(['Minimum 1 credit']);
    expect(out).toEqual(['Auto top-up is off.\n']);
    process.exitCode = 0;
  });
});
