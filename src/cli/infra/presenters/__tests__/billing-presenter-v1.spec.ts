import { afterEach, describe, expect, it, vi } from 'vitest';
import { WaldeBillingError, WaldeConfigurationError } from '@walde.ai/sdk';
import type { BillingCatalog, BillingCatalogPlan, BillingInvoicesPage, BillingPlan, BillingQuote, BillingStatus } from '@walde.ai/sdk';

import { BillingBankConfirmationError } from '@/cli/domain/interactors/billing-command-context';
import { UserError } from '@/cli/domain/exceptions';
import {
  BillingPresenterV1,
  billingErrorMessage,
  formatBillingDate,
  formatBillingInvoices,
  formatBillingPlans,
  formatBillingQuote,
  formatBillingStatus,
  formatCard,
  formatEur,
  formatPlanIncludes,
} from '@/cli/infra/presenters/billing-presenter-v1';

/** Every console block of `walde billing` (spec issues/2026-12-19-stripe-billing, spec-02), line by line, in UTC. */

const UTC = { timeZone: 'UTC' };
const HUB = 'https://hub.walde.ai/settings/billing';

const DEC_19_2026 = 1797638400000;
const JAN_2_2027 = 1798848000000;
const JAN_19_2027 = 1800316800000;

const ALLOWANCES = [
  { category: 'project', selector: '*', unit: 'months', amount: 1 },
  { category: 'storage', selector: '*', unit: 'bytes', amount: 5 },
  { category: 'egress', selector: '*', unit: 'bytes', amount: 10 },
  { category: 'apiCompute', selector: '*', unit: 'requests', amount: 1000000 },
  { category: 'apiCompute', selector: '*', unit: 'megabyteMilliseconds', amount: 5 },
];

const LITE: BillingCatalogPlan = { productId: 'lite', priceId: 'monthly', name: 'Lite', amountEurcent: 1000, includedMicroCredits: 0, allowances: ALLOWANCES };
const PRO_OFFER: BillingCatalogPlan = { productId: 'pro', priceId: 'monthly', name: 'Pro', amountEurcent: 15000, includedMicroCredits: 3000000, allowances: ALLOWANCES };

const PRO: BillingPlan = { ...PRO_OFFER, periodStart: DEC_19_2026, periodEnd: JAN_19_2027, managedBy: 'stripe', upgradeAvailable: true };

const DETAILS: BillingStatus['details'] = {
  configured: true, customerType: 'business', name: 'Harbour Digital Ltd', email: 'billing@harbourdigital.ie',
  address: { line1: '12 Grand Canal Quay', line2: '', city: 'Dublin 2', postalCode: 'D02 X576', state: '', country: 'IE' },
  taxId: { type: 'eu_vat', value: 'IE3456789KH', status: 'verified' },
  updatedAt: DEC_19_2026,
};

const CARD = { brand: 'visa', last4: '4242', expMonth: 8, expYear: 2028 };

const PRO_STATUS: BillingStatus = {
  plan: PRO, scheduledChange: null, renewal: { at: JAN_19_2027, totalEurcent: 18450 }, paymentMethod: CARD, details: DETAILS, hasInvoices: true,
};

const CREDITS = { availableMicroCredits: 7740000, planMicroCredits: 1240000, planIncludedMicroCredits: 3000000, purchasedMicroCredits: 6500000 };

const CATALOG: BillingCatalog = {
  plans: [LITE, PRO_OFFER],
  credit: { productId: 'credit-1', priceId: 'pack', amountEurcent: 5000, maxQuantity: 200 },
  countries: [],
  publishableKey: 'pk_test_51Q',
  termsUrl: 'https://walde.ai/terms',
};

const STANDARD_TAX = (amountEurcent: number) => ({ treatment: 'standard' as const, name: 'VAT', ratePercent: '23', amountEurcent });

const UPGRADE_QUOTE: BillingQuote = {
  lines: [{ kind: 'plan', name: 'Pro', quantity: 1, periodStart: JAN_2_2027, periodEnd: JAN_19_2027, prorated: true, amountEurcent: 7677 }],
  tax: STANDARD_TAX(1766), totalEurcent: 9443, renewal: { at: JAN_19_2027, totalEurcent: 18450 },
};

const SUBSCRIBE_QUOTE: BillingQuote = {
  lines: [{ kind: 'plan', name: 'Pro', quantity: 1, periodStart: DEC_19_2026, periodEnd: JAN_19_2027, prorated: false, amountEurcent: 15000 }],
  tax: STANDARD_TAX(3450), totalEurcent: 18450, renewal: null,
};

const CREDITS_QUOTE: BillingQuote = {
  lines: [{ kind: 'credits', name: '', quantity: 5, periodStart: 0, periodEnd: 0, prorated: false, amountEurcent: 25000 }],
  tax: STANDARD_TAX(5750), totalEurcent: 30750, renewal: null,
};

describe('walde billing formatters', () => {
  it('formats euro cents and local dates', () => {
    expect(formatEur(18450)).toBe('184.50 EUR');
    expect(formatEur(5)).toBe('0.05 EUR');
    expect(formatEur(-6150)).toBe('-61.50 EUR');
    expect(formatBillingDate(JAN_19_2027, 'UTC')).toBe('19 Jan 2027');
    expect(formatBillingDate(JAN_2_2027, 'UTC')).toBe('2 Jan 2027');
    expect(formatCard(CARD)).toBe('Visa ending 4242, expires 08/28');
    expect(formatCard({ brand: 'amex', last4: '0005', expMonth: 12, expYear: 2031 })).toBe('American Express ending 0005, expires 12/31');
  });

  it('status: a Pro plan renewing', () => {
    expect(formatBillingStatus(PRO_STATUS, CREDITS, UTC)).toBe([
      'Plan      Pro, 150.00 EUR a month + VAT',
      'Renews    19 Jan 2027, 184.50 EUR incl. VAT',
      'Credits   7.74 available (plan 1.24 of 3, purchased 6.50)',
      'Card      Visa ending 4242, expires 08/28',
    ].join('\n'));
  });

  it('status: a downgrade scheduled', () => {
    const status: BillingStatus = {
      ...PRO_STATUS,
      scheduledChange: { kind: 'change', at: JAN_19_2027, plan: { productId: 'lite', priceId: 'monthly', name: 'Lite' } },
      renewal: { at: JAN_19_2027, totalEurcent: 1230 },
    };
    expect(formatBillingStatus(status, CREDITS, UTC).split('\n').slice(0, 2)).toEqual([
      'Plan      Pro, 150.00 EUR a month + VAT',
      'Changes   to Lite on 19 Jan 2027, 12.30 EUR incl. VAT',
    ]);
  });

  it('status: a cancellation scheduled', () => {
    const status: BillingStatus = { ...PRO_STATUS, scheduledChange: { kind: 'cancel', at: JAN_19_2027, plan: null }, renewal: null };
    expect(formatBillingStatus(status, CREDITS, UTC).split('\n').slice(0, 2)).toEqual([
      'Plan      Pro, 150.00 EUR a month + VAT',
      'Ends      19 Jan 2027',
    ]);
  });

  it('status: no plan and no card', () => {
    const status: BillingStatus = { ...PRO_STATUS, plan: null, renewal: null, paymentMethod: null };
    const credits = { availableMicroCredits: 4200000, planMicroCredits: 0, planIncludedMicroCredits: 0, purchasedMicroCredits: 4200000 };
    expect(formatBillingStatus(status, credits, UTC)).toBe([
      'Plan      none',
      'Credits   4.20 available (purchased 4.20)',
      'Card      none',
    ].join('\n'));
  });

  it('plans: the table with the plan in force marked', () => {
    expect(formatBillingPlans(CATALOG, PRO)).toBe([
      '       Price                      Includes',
      'Lite   10.00 EUR a month + VAT    1 project, 5 GB storage, 10 GB transfer, 1M API requests, 5 GB-h compute',
      'Pro *  150.00 EUR a month + VAT   3 credits a month, 1 project, 5 GB storage, 10 GB transfer, 1M API requests, 5 GB-h compute',
    ].join('\n'));
    expect(formatPlanIncludes({ ...LITE, includedMicroCredits: 1000000, allowances: [{ category: 'project', selector: '*', unit: 'months', amount: 2 }, { category: 'apiCompute', selector: '*', unit: 'requests', amount: 500000 }] }))
      .toBe('1 credit a month, 2 projects, 500K API requests');
  });

  it('quote: an upgrade, a first subscription, and credits', () => {
    expect(formatBillingQuote({ title: 'Upgrade to Pro', quote: UPGRADE_QUOTE, totalLabel: 'Due today' }, UTC)).toBe([
      'Upgrade to Pro',
      '  Pro, 2 to 19 Jan     76.77 EUR',
      '  VAT 23%              17.66 EUR',
      '  Due today            94.43 EUR',
      'Then 184.50 EUR / month from 19 Jan.',
    ].join('\n'));
    expect(formatBillingQuote({ title: 'Pro', quote: SUBSCRIBE_QUOTE, totalLabel: 'Due today' }, UTC)).toBe([
      'Pro',
      '  Pro, monthly        150.00 EUR',
      '  VAT 23%              34.50 EUR',
      '  Due today           184.50 EUR',
    ].join('\n'));
    expect(formatBillingQuote({ title: null, quote: CREDITS_QUOTE, totalLabel: 'Total' }, UTC)).toBe([
      '  5 credits           250.00 EUR',
      '  VAT 23%              57.50 EUR',
      '  Total               307.50 EUR',
    ].join('\n'));
  });

  it('quote: the tax labels of the reverse charge and of no tax, a range across months, and one credit', () => {
    const reverse: BillingQuote = { ...CREDITS_QUOTE, tax: { treatment: 'reverse-charge', name: 'VAT', ratePercent: '0', amountEurcent: 0 }, totalEurcent: 25000 };
    expect(formatBillingQuote({ title: null, quote: reverse, totalLabel: 'Total' }, UTC).split('\n')[1]).toBe('  VAT reverse charge    0.00 EUR');
    const none: BillingQuote = { ...CREDITS_QUOTE, lines: [{ ...CREDITS_QUOTE.lines[0]!, quantity: 1, amountEurcent: 5000 }], tax: { treatment: 'none', name: '', ratePercent: '0', amountEurcent: 0 }, totalEurcent: 5000 };
    expect(formatBillingQuote({ title: null, quote: none, totalLabel: 'Total' }, UTC).split('\n').slice(0, 2)).toEqual([
      '  1 credit             50.00 EUR',
      '  Tax 0%                0.00 EUR',
    ]);
    const across: BillingQuote = { ...UPGRADE_QUOTE, lines: [{ ...UPGRADE_QUOTE.lines[0]!, periodStart: Date.UTC(2026, 11, 28) }] };
    expect(formatBillingQuote({ title: 'Upgrade to Pro', quote: across, totalLabel: 'Due today' }, UTC).split('\n')[1]).toBe('  Pro, 28 Dec to 19 Jan    76.77 EUR');
  });

  it('invoices: the table, and the command that lists the older ones', () => {
    const page: BillingInvoicesPage = {
      invoices: [
        { invoiceId: 'in_1QaZ', number: 'WLD-2026-0187', issuedAt: DEC_19_2026, description: 'Pro plan, 19 Dec 2026 to 19 Jan 2027', totalEurcent: 18450, status: 'paid' },
        { invoiceId: 'in_1QYk', number: 'WLD-2026-0171', issuedAt: Date.UTC(2026, 11, 2), description: '5 credits', totalEurcent: 30750, status: 'paid' },
      ],
      next: '',
    };
    expect(formatBillingInvoices(page, UTC)).toBe([
      'Date          Number           Description                              Total        Status',
      '19 Dec 2026   WLD-2026-0187    Pro plan, 19 Dec 2026 to 19 Jan 2027     184.50 EUR   Paid',
      '2 Dec 2026    WLD-2026-0171    5 credits                                307.50 EUR   Paid',
    ].join('\n'));
    const more = formatBillingInvoices({ ...page, next: 'in_1QYk' }, UTC).split('\n');
    expect(more[more.length - 1]).toBe('Older: walde billing invoices --before in_1QYk');
    expect(formatBillingInvoices({ invoices: [], next: '' }, UTC)).toBe('No invoices yet.');
  });

  it('errors: the sentence, and the hub address where the user acts in the hub', () => {
    expect(billingErrorMessage(new WaldeBillingError('forbidden', 'Only account owners can manage billing.'), HUB)).toBe('Only account owners can manage billing.');
    expect(billingErrorMessage(new WaldeBillingError('card-required', 'Add a card first.'), HUB)).toBe(`Add a card in the hub first: ${HUB}`);
    expect(billingErrorMessage(new WaldeBillingError('details-missing', 'Add billing details first.'), HUB)).toBe(`Add billing details in the hub first: ${HUB}`);
    expect(billingErrorMessage(new WaldeBillingError('card-declined', 'Card declined: insufficient funds. Nothing was charged.'), HUB))
      .toBe('Card declined: insufficient funds. Nothing was charged.');
    expect(billingErrorMessage(new BillingBankConfirmationError(), HUB))
      .toBe(`Your bank asks to confirm this payment. Pay in the hub: ${HUB}. Nothing was charged.`);
    expect(billingErrorMessage(new WaldeBillingError('plan-managed', 'Contact support to change your plan.'), HUB)).toBe('Contact support to change your plan.');
    expect(billingErrorMessage(new WaldeConfigurationError('This platform version has no billing.'), HUB)).toBe('This platform version has no billing.');
  });
});

describe('BillingPresenterV1', () => {
  afterEach(() => { process.exitCode = undefined; });

  function make(options: { terminal?: boolean; answers?: string[] } = {}) {
    const out: string[] = [];
    const errors: string[] = [];
    const asked: string[] = [];
    const answers = [...(options.answers ?? [])];
    const presenter = new BillingPresenterV1({
      write: (text) => { out.push(text); },
      writeError: (text) => { errors.push(text); },
      stdinIsTerminal: () => options.terminal ?? true,
      readAnswer: async (question) => { asked.push(question); return answers.shift() ?? ''; },
      timeZone: 'UTC',
    });
    return { presenter, out, errors, asked };
  }

  it('asks the spec questions with (y/N) and reads y or yes as yes', async () => {
    const { presenter, asked } = make({ answers: ['y', 'YES', '', 'n'] });
    expect(await presenter.confirmPayment(9443, CARD)).toBe(true);
    expect(await presenter.confirmTerms('https://walde.ai/terms')).toBe(true);
    expect(await presenter.confirmDowngrade('Lite', JAN_19_2027)).toBe(false);
    expect(await presenter.confirmCancel('Pro', JAN_19_2027)).toBe(false);
    expect(asked).toEqual([
      'Pay 94.43 EUR with Visa ending 4242? (y/N) ',
      'I accept the terms and conditions (https://walde.ai/terms). (y/N) ',
      'Change to Lite? Starts on 19 Jan 2027. (y/N) ',
      'Cancel Pro? Pro stays until 19 Jan 2027. (y/N) ',
    ]);
  });

  it('refuses a prompt without a terminal, naming its flag', async () => {
    const { presenter, asked } = make({ terminal: false });
    await expect(presenter.confirmPayment(9443, CARD)).rejects.toThrow(new UserError('no terminal to confirm. Pass --yes.'));
    await expect(presenter.confirmTerms('https://walde.ai/terms')).rejects.toThrow('no terminal to confirm. Pass --accept-terms.');
    await expect(presenter.confirmCancel('Pro', JAN_19_2027)).rejects.toThrow('no terminal to confirm. Pass --yes.');
    expect(asked).toEqual([]);
  });

  it('prints the outcome lines', () => {
    const { presenter, out } = make();
    presenter.presentPlanActive('Pro');
    presenter.presentDowngradeScheduled('Lite', JAN_19_2027);
    presenter.presentCancelScheduled('Pro', JAN_19_2027);
    presenter.presentKept('Pro', JAN_19_2027);
    presenter.presentCreditsAdded(5);
    presenter.presentCreditsAdded(1);
    presenter.presentInvoiceUrl('https://pay.stripe.com/invoice/acct_1Q/pdf');
    presenter.presentJson({ a: 1, b: [2] });
    expect(out.join('')).toBe([
      'Pro is active.', 'Lite starts on 19 Jan 2027.', 'Pro ends on 19 Jan 2027.', 'Pro renews on 19 Jan 2027.',
      '5 credits added.', '1 credit added.', 'https://pay.stripe.com/invoice/acct_1Q/pdf', '{"a":1,"b":[2]}', '',
    ].join('\n'));
  });

  it('prints Error: <message> on stderr and sets the exit code', () => {
    const { presenter, errors } = make();
    presenter.presentError(new WaldeBillingError('forbidden', 'Only account owners can manage billing.'), HUB);
    expect(errors).toEqual(['Error: Only account owners can manage billing.']);
    expect(process.exitCode).toBe(1);
  });

  it('names the command that shows the access when the platform names a missing permission', () => {
    const { presenter, errors } = make();
    const sentence = 'You do not have permission to perform home.billing.manage. You need plan:change on the account.';
    presenter.presentError(new WaldeBillingError('forbidden', sentence), HUB);
    expect(errors).toEqual([`Error: ${sentence}`, '  See your access with: walde member show']);
  });

  it('prints the status, the plans, the quote and the invoices through write', () => {
    const { presenter, out } = make();
    presenter.presentStatus(PRO_STATUS, CREDITS);
    presenter.presentPlans(CATALOG, null);
    presenter.presentQuote({ title: null, quote: CREDITS_QUOTE, totalLabel: 'Total' });
    presenter.presentInvoices({ invoices: [], next: '' });
    const text = out.join('');
    expect(text).toContain('Card      Visa ending 4242, expires 08/28\n');
    expect(text).toContain('Pro   150.00 EUR a month + VAT');
    expect(text).toContain('  Total               307.50 EUR\n');
    expect(text.endsWith('No invoices yet.\n')).toBe(true);
    vi.restoreAllMocks();
  });
});
