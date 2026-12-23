import { describe, expect, it, vi } from 'vitest';
import type { BillingSettlementPreview, BillingStanding } from '@walde.ai/sdk';

import { SettlementRefusal } from '@/cli/domain/interactors/command-billing-pay';
import { BillingPresenterV1, formatSettlementPreview, formatStandingLine } from '@/cli/infra/presenters/billing-presenter-v1';

/** `walde billing pay` and the status's overdue line (spec issues/2026-12-19-stripe-billing, spec-04). */

const RESTART: BillingSettlementPreview = {
  kind: 'restart',
  productName: 'Pro',
  periodStart: '2027-02-02T10:14:00.000Z',
  periodEnd: '2027-03-02T10:14:00.000Z',
  lines: [{ kind: 'plan', netEurcent: 15000 }, { kind: 'usage', netEurcent: 1900 }],
  tax: { treatment: 'standard', ratePercent: '23', eurcent: 3887 },
  dueEurcent: 20787,
};

const standing = (patch: Partial<BillingStanding>): BillingStanding => ({
  stage: 'current',
  clockStartedAt: '2027-01-26T09:00:00.000Z',
  payBy: '2027-02-02T09:00:00.000Z',
  keepAccountBy: '2027-02-16T09:00:00.000Z',
  items: [],
  totalEurcent: 20787,
  withdrawnUsageEurcent: 0,
  ...patch,
});

describe('formatSettlementPreview', () => {
  it('renders the spec block for a restart', () => {
    expect(formatSettlementPreview(RESTART)).toBe(
      [
        'Pay and restart Pro',
        'Renews on the 2nd from now on.',
        '',
        'Pro, 2 Feb to 2 Mar      150.00 EUR',
        'Usage beyond credits      19.00 EUR',
        'VAT 23%                   38.87 EUR',
        'Due today                207.87 EUR',
        '',
      ].join('\n'),
    );
  });

  it('usage alone titles Pay now without a lead; reverse charge keeps its label', () => {
    const text = formatSettlementPreview({
      ...RESTART,
      kind: 'pay',
      productName: '',
      periodStart: '',
      periodEnd: '',
      lines: [{ kind: 'usage', netEurcent: 1900 }],
      tax: { treatment: 'reverse-charge', ratePercent: '0', eurcent: 0 },
      dueEurcent: 1900,
    });
    expect(text.split('\n').slice(0, 5)).toEqual([
      'Pay now',
      '',
      'Usage beyond credits      19.00 EUR',
      'VAT reverse charge         0.00 EUR',
      'Due today                 19.00 EUR',
    ]);
  });
});

describe('formatStandingLine', () => {
  it('is the strip text of each stage, without the action', () => {
    const renewal = { kind: 'renewal' as const, invoiceId: 'in_1', productName: 'Pro', periodStart: '2027-01-19T09:00:00.000Z', amountEurcent: 18450 };
    expect(formatStandingLine(standing({ stage: 'overdue', items: [renewal] }))).toBe('Your Pro renewal payment failed.');
    expect(formatStandingLine(standing({ stage: 'overdue', totalEurcent: 2337 }))).toBe('Your payment of 23.37 EUR failed.');
    expect(formatStandingLine(standing({ stage: 'out-of-credits', totalEurcent: 18450 }))).toBe(
      '184.50 EUR is overdue. Pay by 2 Feb 2027 to prevent service interruptions.',
    );
    expect(formatStandingLine(standing({ stage: 'paused' }))).toBe('Agents are paused. Pay 207.87 EUR to resume.');
    expect(formatStandingLine(standing({ stage: 'final-notice' }))).toBe('Final notice: pay 207.87 EUR by 16 Feb 2027 to keep your account.');
    expect(formatStandingLine(standing({ stage: 'closure-queue', totalEurcent: 123450 }))).toBe('Final notice: pay 1,234.50 EUR to keep your account.');
    expect(formatStandingLine(standing({ stage: 'current' }))).toBeNull();
    expect(formatStandingLine(standing({ stage: 'closing' }))).toBeNull();
  });
});

describe('BillingPresenterV1 spec-04 lines', () => {
  it('prints Paid, the sentence for nothing to pay, and the bank line without Error:', () => {
    const write = vi.fn();
    const writeError = vi.fn();
    const presenter = new BillingPresenterV1({ write, writeError });
    presenter.presentSettled(20787);
    presenter.presentNothingToPay('Nothing is overdue.');
    presenter.presentError(new SettlementRefusal('Your bank needs you to confirm this payment: https://hub.walde.ai/settings/billing'), 'https://hub.walde.ai/settings/billing');
    expect(write.mock.calls.map((call) => call[0])).toEqual(['Paid 207.87 EUR.\n', 'Nothing is overdue.\n']);
    expect(writeError).toHaveBeenCalledWith('Your bank needs you to confirm this payment: https://hub.walde.ai/settings/billing');
    process.exitCode = undefined;
  });

  it('asks Pay <due>?', async () => {
    const readAnswer = vi.fn(async () => 'y');
    const presenter = new BillingPresenterV1({ write: vi.fn(), stdinIsTerminal: () => true, readAnswer });
    expect(await presenter.confirmSettlement(20787)).toBe(true);
    expect(readAnswer).toHaveBeenCalledWith('Pay 207.87 EUR? (y/N) ');
  });
});
