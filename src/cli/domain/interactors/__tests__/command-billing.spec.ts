import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, WaldeBillingError, err, ok } from '@walde.ai/sdk';
import type {
  BillingCatalog,
  BillingCatalogPlan,
  BillingInvoice,
  BillingPayment,
  BillingPlan,
  BillingQuote,
  BillingStatus,
  CredentialsProvider,
  S3ClientFactory,
  UsageSummary,
  WaldeAdmin,
  WaldeAdminConfigData,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { Config } from '@/cli/domain/entities/Config';
import {
  BillingBankConfirmationError,
  DEFAULT_BILLING_HUB_URL,
  billingHubUrl,
  openBillingContext,
  type BillingCommandContext,
} from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingBuy } from '@/cli/domain/interactors/command-billing-buy';
import { CommandBillingCancel } from '@/cli/domain/interactors/command-billing-cancel';
import { CommandBillingInvoice } from '@/cli/domain/interactors/command-billing-invoice';
import { CommandBillingInvoices } from '@/cli/domain/interactors/command-billing-invoices';
import { CommandBillingKeep } from '@/cli/domain/interactors/command-billing-keep';
import { CommandBillingPlan } from '@/cli/domain/interactors/command-billing-plan';
import { CommandBillingPlans } from '@/cli/domain/interactors/command-billing-plans';
import { CommandBillingPay } from '@/cli/domain/interactors/command-billing-pay';
import { CommandBillingStatus } from '@/cli/domain/interactors/command-billing-status';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

/** The `walde billing` interactors (spec issues/2026-12-19-stripe-billing, spec-02) over a fake billing chain. */

const HUB = 'https://hub.walde.ai/settings/billing';
const DEC_19_2026 = 1797638400000;
const JAN_19_2027 = 1800316800000;

const LITE: BillingCatalogPlan = { productId: 'lite', priceId: 'monthly', name: 'Lite', amountEurcent: 1000, includedMicroCredits: 0, allowances: [] };
const PRO_OFFER: BillingCatalogPlan = { productId: 'pro', priceId: 'monthly', name: 'Pro', amountEurcent: 15000, includedMicroCredits: 3000000, allowances: [] };
const plan = (offer: BillingCatalogPlan, patch: Partial<BillingPlan> = {}): BillingPlan =>
  ({ ...offer, periodStart: DEC_19_2026, periodEnd: JAN_19_2027, managedBy: 'stripe', upgradeAvailable: true, ...patch });

const CATALOG: BillingCatalog = {
  plans: [LITE, PRO_OFFER],
  credit: { productId: 'credit-1', priceId: 'pack', amountEurcent: 5000, maxQuantity: 200 },
  countries: [],
  publishableKey: 'pk_test',
  termsUrl: 'https://walde.ai/terms',
};

const CARD = { brand: 'visa', last4: '4242', expMonth: 8, expYear: 2028 };

const DETAILS: BillingStatus['details'] = {
  configured: true, customerType: 'business', name: 'Harbour Digital Ltd', email: 'billing@harbourdigital.ie',
  address: { line1: '12 Grand Canal Quay', line2: '', city: 'Dublin 2', postalCode: 'D02 X576', state: '', country: 'IE' },
  taxId: { type: 'eu_vat', value: 'IE3456789KH', status: 'verified' },
  updatedAt: DEC_19_2026,
};

const status = (patch: Partial<BillingStatus> = {}): BillingStatus => ({
  plan: null, scheduledChange: null, renewal: null, paymentMethod: CARD, details: DETAILS, hasInvoices: false, ...patch,
});

const USAGE = { includedMicroCredits: 1240000, purchasedMicroCredits: 6500000 } as UsageSummary;

const quote = (totalEurcent: number, patch: Partial<BillingQuote> = {}): BillingQuote => ({
  lines: [{ kind: 'credits', name: '', quantity: 5, periodStart: 0, periodEnd: 0, prorated: false, amountEurcent: totalEurcent }],
  tax: { treatment: 'standard', name: 'VAT', ratePercent: '23', amountEurcent: 0 },
  totalEurcent,
  renewal: null,
  ...patch,
});

const PAID: BillingPayment = { paymentId: 'in_1QaZ', status: 'succeeded', clientSecret: '' };
const NEEDS_BANK: BillingPayment = { paymentId: 'in_3DS', status: 'requires-action', clientSecret: 'pi_secret' };
const TOTAL_CHANGED = new WaldeBillingError('total-changed', 'billing/total-changed');

type Answer<T> = T | Error;

interface FakeState {
  status: Answer<BillingStatus>;
  quotes: Array<Answer<BillingQuote>>;
  charges: Array<Answer<unknown>>;
  cancelled?: BillingStatus;
  kept?: BillingStatus;
  invoicePages?: Array<{ invoices: BillingInvoice[]; next: string }>;
  /** Spec-04: the standing read; absent, the route refuses (an older platform). */
  standing?: Answer<unknown>;
  previews?: Array<Answer<unknown>>;
  settlements?: Array<Answer<unknown>>;
}

function leaf<T>(produce: () => Answer<T> | undefined) {
  return {
    resolve: async () => {
      const value = produce();
      return value instanceof Error ? err(value) : ok(value as T);
    },
  };
}

function install(state: FakeState) {
  const calls = {
    quote: [] as unknown[], subscribe: [] as unknown[], change: [] as unknown[], buy: [] as unknown[],
    abandon: [] as string[], cancel: 0, keep: 0, list: [] as unknown[], pdf: [] as string[], settle: [] as unknown[],
  };
  const billing = {
    status: () => leaf(() => state.status),
    catalog: () => leaf(() => CATALOG),
    quote: (input: unknown) => { calls.quote.push(input); return leaf(() => state.quotes.shift()); },
    plan: () => ({
      subscribe: (input: unknown) => { calls.subscribe.push(input); return leaf(() => state.charges.shift()); },
      change: (input: unknown) => { calls.change.push(input); return leaf(() => state.charges.shift()); },
      cancel: () => { calls.cancel += 1; return leaf(() => state.cancelled); },
      keep: () => { calls.keep += 1; return leaf(() => state.kept); },
    }),
    credits: () => ({ buy: (input: unknown) => { calls.buy.push(input); return leaf(() => state.charges.shift()); } }),
    payment: ({ paymentId }: { paymentId: string }) => ({ abandon: () => { calls.abandon.push(paymentId); return leaf(() => undefined); } }),
    invoices: () => ({
      list: (input: { limit: number; before?: string }) => {
        calls.list.push(input);
        const pages = state.invoicePages ?? [];
        const index = input.before === undefined || input.before === '' ? 0 : pages.findIndex((page) => page.invoices[0]?.invoiceId === input.before);
        return leaf(() => pages[index] ?? { invoices: [], next: '' });
      },
    }),
    standing: () => leaf(() => state.standing ?? new Error('no standing route')),
    settle: () => ({
      preview: () => leaf(() => state.previews?.shift()),
      pay: (input: unknown) => { calls.settle.push(input); return leaf(() => state.settlements?.shift()); },
    }),
    invoice: ({ invoiceId }: { invoiceId: string }) => ({
      pdfUrl: () => { calls.pdf.push(invoiceId); return leaf(() => `https://pay.stripe.com/invoice/${invoiceId}/pdf`); },
    }),
  };
  let minted = 0;
  const context = {
    billing,
    usage: { summary: () => leaf(() => USAGE) },
    hubUrl: HUB,
    mintRequestId: () => `01JFQ7Z8X9Y0A1B2C3D4E5F6G${minted++}`,
  } as unknown as BillingCommandContext;
  return { context, calls };
}

function presenter(answers: { terms?: boolean; pay?: boolean[]; downgrade?: boolean; cancel?: boolean } = {}) {
  const pay = [...(answers.pay ?? [true, true])];
  return {
    presentStatus: vi.fn(), presentJson: vi.fn(), presentPlans: vi.fn(), presentQuote: vi.fn(),
    confirmTerms: vi.fn(async () => answers.terms ?? true),
    confirmPayment: vi.fn(async () => pay.shift() ?? true),
    confirmDowngrade: vi.fn(async () => answers.downgrade ?? true),
    confirmCancel: vi.fn(async () => answers.cancel ?? true),
    presentPlanActive: vi.fn(), presentDowngradeScheduled: vi.fn(), presentCancelScheduled: vi.fn(), presentKept: vi.fn(),
    presentCreditsAdded: vi.fn(), presentInvoices: vi.fn(), presentInvoiceUrl: vi.fn(), presentError: vi.fn(),
    presentAutoTopUp: vi.fn(), presentAutoTopUpOn: vi.fn(), presentAutoTopUpOff: vi.fn(),
    presentSettlementPreview: vi.fn(), confirmSettlement: vi.fn(async () => pay.shift() ?? true), presentSettled: vi.fn(), presentNothingToPay: vi.fn(),
  } satisfies IBillingPresenter;
}

const CONSUMER = { ...DETAILS, customerType: 'consumer' as const, taxId: { type: '' as const, value: '', status: '' as const } };

describe('walde billing status', () => {
  it('prints the status with the credits of the usage summary', async () => {
    const { context } = install({ status: status({ plan: plan(PRO_OFFER) }), quotes: [], charges: [] });
    const view = presenter();
    await new CommandBillingStatus(context, view).execute({});
    expect(view.presentStatus).toHaveBeenCalledWith(status({ plan: plan(PRO_OFFER) }), {
      availableMicroCredits: 7740000, planMicroCredits: 1240000, planIncludedMicroCredits: 3000000, purchasedMicroCredits: 6500000,
    }, null);
  });

  it('spec-04: passes the standing on, and --json carries it', async () => {
    const standing = { stage: 'paused', clockStartedAt: '', payBy: '', keepAccountBy: '', items: [], totalEurcent: 20787, withdrawnUsageEurcent: 0 };
    const { context } = install({ status: status(), quotes: [], charges: [], standing });
    const view = presenter();
    await new CommandBillingStatus(context, view).execute({});
    expect(view.presentStatus.mock.calls[0]?.[2]).toEqual(standing);
    await new CommandBillingStatus(context, view).execute({ json: true });
    expect(view.presentJson.mock.calls[0]?.[0]).toMatchObject({ standing });
  });

  it('--json prints the SDK answer with the credits added', async () => {
    const { context } = install({ status: status(), quotes: [], charges: [] });
    const view = presenter();
    await new CommandBillingStatus(context, view).execute({ json: true });
    expect(view.presentJson).toHaveBeenCalledWith({
      ...status(),
      credits: { availableMicroCredits: 7740000, planMicroCredits: 1240000, planIncludedMicroCredits: 0, purchasedMicroCredits: 6500000 },
    });
    expect(view.presentStatus).not.toHaveBeenCalled();
  });

  it('a member is refused with the forbidden reason', async () => {
    const forbidden = new WaldeBillingError('forbidden', 'Only account owners can manage billing.');
    const { context } = install({ status: forbidden, quotes: [], charges: [] });
    await expect(new CommandBillingStatus(context, presenter()).execute({})).rejects.toBe(forbidden);
  });
});

describe('walde billing plans', () => {
  it('prints the catalog with the plan in force, or the catalog as JSON', async () => {
    const { context } = install({ status: status({ plan: plan(PRO_OFFER) }), quotes: [], charges: [] });
    const view = presenter();
    await new CommandBillingPlans(context, view).execute({});
    expect(view.presentPlans).toHaveBeenCalledWith(CATALOG, plan(PRO_OFFER));
    await new CommandBillingPlans(context, view).execute({ json: true });
    expect(view.presentJson).toHaveBeenCalledWith(CATALOG);
  });
});

describe('walde billing plan', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('subscribes a consumer: quote, terms, pay with the saved card, active', async () => {
    const subscribeQuote = quote(18450, { lines: [{ kind: 'plan', name: 'Pro', quantity: 1, periodStart: DEC_19_2026, periodEnd: JAN_19_2027, prorated: false, amountEurcent: 15000 }] });
    const { context, calls } = install({ status: status({ details: CONSUMER }), quotes: [subscribeQuote], charges: [PAID] });
    const view = presenter();
    await new CommandBillingPlan(context, view).execute({ productId: 'pro' });
    expect(calls.quote).toEqual([{ kind: 'subscribe', productId: 'pro', priceId: 'monthly', quantity: 0 }]);
    expect(view.presentQuote).toHaveBeenCalledWith({ title: 'Pro', quote: subscribeQuote, totalLabel: 'Due today' });
    expect(view.confirmTerms).toHaveBeenCalledWith('https://walde.ai/terms');
    expect(view.confirmPayment).toHaveBeenCalledWith(18450, CARD);
    expect(calls.subscribe).toEqual([{
      productId: 'pro', priceId: 'monthly', paymentMethod: { kind: 'saved' }, expectedTotalEurcent: 18450, termsAccepted: true, requestId: '01JFQ7Z8X9Y0A1B2C3D4E5F6G0',
    }]);
    expect(view.presentPlanActive).toHaveBeenCalledWith('Pro');
  });

  it('upgrades a business without the terms prompt', async () => {
    const upgradeQuote = quote(9443, { renewal: { at: JAN_19_2027, totalEurcent: 18450 } });
    const { context, calls } = install({ status: status({ plan: plan(LITE) }), quotes: [upgradeQuote], charges: [{ change: 'upgrade', payment: PAID }] });
    const view = presenter();
    await new CommandBillingPlan(context, view).execute({ productId: 'pro' });
    expect(calls.quote).toEqual([{ kind: 'change', productId: 'pro', priceId: 'monthly', quantity: 0 }]);
    expect(view.presentQuote).toHaveBeenCalledWith({ title: 'Upgrade to Pro', quote: upgradeQuote, totalLabel: 'Due today' });
    expect(view.confirmTerms).not.toHaveBeenCalled();
    expect(calls.change).toEqual([{ productId: 'pro', priceId: 'monthly', expectedTotalEurcent: 9443, termsAccepted: false, requestId: '01JFQ7Z8X9Y0A1B2C3D4E5F6G0' }]);
    expect(view.presentPlanActive).toHaveBeenCalledWith('Pro');
  });

  it('downgrades at the renewal after one confirmation, without a quote', async () => {
    const { context, calls } = install({ status: status({ plan: plan(PRO_OFFER) }), quotes: [], charges: [{ change: 'downgrade', payment: null }] });
    const view = presenter();
    await new CommandBillingPlan(context, view).execute({ productId: 'lite' });
    expect(calls.quote).toEqual([]);
    expect(view.confirmDowngrade).toHaveBeenCalledWith('Lite', JAN_19_2027);
    expect(calls.change).toEqual([{ productId: 'lite', priceId: 'monthly', expectedTotalEurcent: 0, termsAccepted: false, requestId: '01JFQ7Z8X9Y0A1B2C3D4E5F6G0' }]);
    expect(view.presentDowngradeScheduled).toHaveBeenCalledWith('Lite', JAN_19_2027);
  });

  it('charges nothing when a prompt is declined', async () => {
    const { context, calls } = install({ status: status({ details: CONSUMER }), quotes: [quote(18450)], charges: [PAID] });
    await new CommandBillingPlan(context, presenter({ terms: false })).execute({ productId: 'pro' });
    expect(calls.subscribe).toEqual([]);

    const second = install({ status: status(), quotes: [quote(18450)], charges: [PAID] });
    const view = presenter({ pay: [false] });
    await new CommandBillingPlan(second.context, view).execute({ productId: 'pro' });
    expect(second.calls.subscribe).toEqual([]);
    expect(view.presentPlanActive).not.toHaveBeenCalled();

    const third = install({ status: status({ plan: plan(PRO_OFFER) }), quotes: [], charges: [] });
    await new CommandBillingPlan(third.context, presenter({ downgrade: false })).execute({ productId: 'lite' });
    expect(third.calls.change).toEqual([]);
  });

  it('--yes answers every prompt, --accept-terms the terms prompt only', async () => {
    const { context, calls } = install({ status: status({ details: CONSUMER }), quotes: [quote(18450)], charges: [PAID] });
    const view = presenter();
    await new CommandBillingPlan(context, view).execute({ productId: 'pro', yes: true });
    expect(view.confirmTerms).not.toHaveBeenCalled();
    expect(view.confirmPayment).not.toHaveBeenCalled();
    expect(calls.subscribe[0]).toMatchObject({ termsAccepted: true });

    const second = install({ status: status({ details: CONSUMER }), quotes: [quote(18450)], charges: [PAID] });
    const view2 = presenter();
    await new CommandBillingPlan(second.context, view2).execute({ productId: 'pro', acceptTerms: true });
    expect(view2.confirmTerms).not.toHaveBeenCalled();
    expect(view2.confirmPayment).toHaveBeenCalledTimes(1);
    expect(second.calls.subscribe[0]).toMatchObject({ termsAccepted: true });
  });

  it('refuses before quoting: a staff plan, missing details, no card, a scheduled cancellation, an unknown or the same plan', async () => {
    const cases: Array<[Partial<BillingStatus>, string, string | null]> = [
      [{ plan: plan(LITE, { managedBy: 'staff' }) }, 'pro', 'plan-managed'],
      [{ details: { ...DETAILS, configured: false } }, 'pro', 'details-missing'],
      [{ paymentMethod: null }, 'pro', 'card-required'],
      [{ plan: plan(LITE), paymentMethod: null }, 'pro', 'card-required'],
      [{ plan: plan(PRO_OFFER), scheduledChange: { kind: 'cancel', at: JAN_19_2027, plan: null } }, 'lite', 'cancellation-scheduled'],
    ];
    for (const [patch, productId, reason] of cases) {
      const { context, calls } = install({ status: status(patch), quotes: [quote(1)], charges: [PAID] });
      const error = await new CommandBillingPlan(context, presenter()).execute({ productId }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(WaldeBillingError);
      expect((error as WaldeBillingError).reason).toBe(reason);
      expect(calls.quote).toEqual([]);
    }
    const scheduled = install({ status: status({ plan: plan(PRO_OFFER), scheduledChange: { kind: 'cancel', at: JAN_19_2027, plan: null } }), quotes: [], charges: [] });
    await expect(new CommandBillingPlan(scheduled.context, presenter()).execute({ productId: 'lite' })).rejects.toThrow('Keep Pro first.');
    const unknown = install({ status: status(), quotes: [], charges: [] });
    await expect(new CommandBillingPlan(unknown.context, presenter()).execute({ productId: 'scale' })).rejects.toThrow(new UserError('No plan scale. Plans: lite, pro.'));
    const same = install({ status: status({ plan: plan(PRO_OFFER) }), quotes: [], charges: [] });
    await expect(new CommandBillingPlan(same.context, presenter()).execute({ productId: 'pro' })).rejects.toThrow(new UserError('Pro is your plan.'));
  });

  it('abandons a payment the bank must confirm, then refuses pointing to the hub', async () => {
    const { context, calls } = install({ status: status({ plan: plan(LITE) }), quotes: [quote(9443)], charges: [{ change: 'upgrade', payment: NEEDS_BANK }] });
    const view = presenter();
    await expect(new CommandBillingPlan(context, view).execute({ productId: 'pro', yes: true })).rejects.toBeInstanceOf(BillingBankConfirmationError);
    expect(calls.abandon).toEqual(['in_3DS']);
    expect(view.presentPlanActive).not.toHaveBeenCalled();
  });

  it('re-quotes once when the total changed and asks again with the new figures', async () => {
    const { context, calls } = install({ status: status(), quotes: [quote(18450), quote(18600)], charges: [TOTAL_CHANGED, PAID] });
    const view = presenter();
    await new CommandBillingPlan(context, view).execute({ productId: 'pro' });
    expect(calls.quote).toHaveLength(2);
    expect(view.presentQuote).toHaveBeenCalledTimes(2);
    expect(view.confirmPayment.mock.calls).toEqual([[18450, CARD], [18600, CARD]]);
    expect(calls.subscribe).toEqual([
      expect.objectContaining({ expectedTotalEurcent: 18450, requestId: '01JFQ7Z8X9Y0A1B2C3D4E5F6G0' }),
      expect.objectContaining({ expectedTotalEurcent: 18600, requestId: '01JFQ7Z8X9Y0A1B2C3D4E5F6G1' }),
    ]);
    expect(view.presentPlanActive).toHaveBeenCalledWith('Pro');

    const twice = install({ status: status(), quotes: [quote(18450), quote(18600)], charges: [TOTAL_CHANGED, TOTAL_CHANGED] });
    await expect(new CommandBillingPlan(twice.context, presenter()).execute({ productId: 'pro', yes: true })).rejects.toBe(TOTAL_CHANGED);
    expect(twice.calls.subscribe).toHaveLength(2);
  });

  it('a decline prints the platform sentence', async () => {
    const declined = new WaldeBillingError('card-declined', 'Card declined: insufficient funds. Nothing was charged.');
    const { context } = install({ status: status(), quotes: [quote(18450)], charges: [declined] });
    await expect(new CommandBillingPlan(context, presenter()).execute({ productId: 'pro', yes: true })).rejects.toBe(declined);
  });
});

describe('walde billing cancel and keep', () => {
  it('cancel confirms, schedules, and prints the end date', async () => {
    const after = status({ plan: plan(PRO_OFFER), scheduledChange: { kind: 'cancel', at: JAN_19_2027, plan: null } });
    const { context, calls } = install({ status: status({ plan: plan(PRO_OFFER) }), quotes: [], charges: [], cancelled: after });
    const view = presenter();
    await new CommandBillingCancel(context, view).execute({});
    expect(view.confirmCancel).toHaveBeenCalledWith('Pro', JAN_19_2027);
    expect(calls.cancel).toBe(1);
    expect(view.presentCancelScheduled).toHaveBeenCalledWith('Pro', JAN_19_2027);
  });

  it('cancel: declined, --yes, no plan, and a staff plan', async () => {
    const declined = install({ status: status({ plan: plan(PRO_OFFER) }), quotes: [], charges: [] });
    await new CommandBillingCancel(declined.context, presenter({ cancel: false })).execute({});
    expect(declined.calls.cancel).toBe(0);

    const yes = install({ status: status({ plan: plan(PRO_OFFER) }), quotes: [], charges: [], cancelled: status({ plan: plan(PRO_OFFER) }) });
    const view = presenter();
    await new CommandBillingCancel(yes.context, view).execute({ yes: true });
    expect(view.confirmCancel).not.toHaveBeenCalled();
    expect(view.presentCancelScheduled).toHaveBeenCalledWith('Pro', JAN_19_2027);

    const none = install({ status: status(), quotes: [], charges: [] });
    await expect(new CommandBillingCancel(none.context, presenter()).execute({})).rejects.toThrow(new UserError('You have no plan.'));
    const staff = install({ status: status({ plan: plan(PRO_OFFER, { managedBy: 'staff' }) }), quotes: [], charges: [] });
    await expect(new CommandBillingCancel(staff.context, presenter()).execute({})).rejects.toThrow('Contact support to change your plan.');
  });

  it('keep clears the scheduled change and prints the renewal', async () => {
    const after = status({ plan: plan(PRO_OFFER), renewal: { at: JAN_19_2027, totalEurcent: 18450 } });
    const { context, calls } = install({ status: status(), quotes: [], charges: [], kept: after });
    const view = presenter();
    await new CommandBillingKeep(context, view).execute();
    expect(calls.keep).toBe(1);
    expect(view.presentKept).toHaveBeenCalledWith('Pro', JAN_19_2027);
  });
});

describe('walde billing buy', () => {
  it('refuses a quantity outside 1 to the catalog maximum with the spec sentence', async () => {
    for (const quantity of ['0', '-1', '201', '1.5', 'five', '']) {
      const { context, calls } = install({ status: status(), quotes: [], charges: [] });
      const error = await new CommandBillingBuy(context, presenter()).execute({ quantity }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(WaldeBillingError);
      expect(error).toMatchObject({ reason: 'quantity', message: 'Buy between 1 and 200 credits.' });
      expect(calls.quote).toEqual([]);
    }
  });

  it('quotes, asks, buys with the saved card, and prints the credits added', async () => {
    const creditsQuote = quote(30750);
    const { context, calls } = install({ status: status(), quotes: [creditsQuote], charges: [PAID] });
    const view = presenter();
    await new CommandBillingBuy(context, view).execute({ quantity: '5' });
    expect(calls.quote).toEqual([{ kind: 'credits', productId: '', priceId: '', quantity: 5 }]);
    expect(view.presentQuote).toHaveBeenCalledWith({ title: null, quote: creditsQuote, totalLabel: 'Total' });
    expect(view.confirmPayment).toHaveBeenCalledWith(30750, CARD);
    expect(calls.buy).toEqual([{ quantity: 5, paymentMethod: { kind: 'saved' }, expectedTotalEurcent: 30750, termsAccepted: false, requestId: '01JFQ7Z8X9Y0A1B2C3D4E5F6G0' }]);
    expect(view.presentCreditsAdded).toHaveBeenCalledWith(5);
  });

  it('refuses without a card or details, and abandons a payment the bank must confirm', async () => {
    const noCard = install({ status: status({ paymentMethod: null }), quotes: [quote(1)], charges: [] });
    await expect(new CommandBillingBuy(noCard.context, presenter()).execute({ quantity: '5' })).rejects.toMatchObject({ reason: 'card-required' });
    const noDetails = install({ status: status({ details: { ...DETAILS, configured: false } }), quotes: [quote(1)], charges: [] });
    await expect(new CommandBillingBuy(noDetails.context, presenter()).execute({ quantity: '5' })).rejects.toMatchObject({ reason: 'details-missing' });

    const bank = install({ status: status(), quotes: [quote(30750)], charges: [NEEDS_BANK] });
    await expect(new CommandBillingBuy(bank.context, presenter()).execute({ quantity: '5', yes: true })).rejects.toBeInstanceOf(BillingBankConfirmationError);
    expect(bank.calls.abandon).toEqual(['in_3DS']);
  });
});

describe('walde billing invoices and invoice', () => {
  const invoice = (invoiceId: string, number: string): BillingInvoice =>
    ({ invoiceId, number, issuedAt: DEC_19_2026, description: 'd', totalEurcent: 100, status: 'paid' });

  it('lists 24 by default, passes --limit and --before, and prints JSON', async () => {
    const page = { invoices: [invoice('in_1', 'WLD-2026-0187')], next: '' };
    const { context, calls } = install({ status: status(), quotes: [], charges: [], invoicePages: [page] });
    const view = presenter();
    await new CommandBillingInvoices(context, view).execute({});
    expect(calls.list[0]).toEqual({ limit: 24, before: '' });
    expect(view.presentInvoices).toHaveBeenCalledWith(page);
    await new CommandBillingInvoices(context, view).execute({ limit: '10', before: 'in_1', json: true });
    expect(calls.list[1]).toEqual({ limit: 10, before: 'in_1' });
    expect(view.presentJson).toHaveBeenCalledWith(page);
    await new CommandBillingInvoices(context, view).execute({ limit: 'ten' });
    expect(calls.list[2]).toEqual({ limit: Number.NaN, before: '' });
  });

  it('prints the PDF address of an invoice id, or of a number found in up to 200 invoices', async () => {
    const pages = [
      { invoices: [invoice('in_a', 'WLD-2026-0190'), invoice('in_b', 'WLD-2026-0189')], next: 'in_c' },
      { invoices: [invoice('in_c', 'WLD-2026-0188'), invoice('in_d', 'WLD-2026-0187')], next: '' },
    ];
    const { context, calls } = install({ status: status(), quotes: [], charges: [], invoicePages: pages });
    const view = presenter();
    await new CommandBillingInvoice(context, view).execute({ ref: 'in_1QaZ' });
    expect(calls.list).toEqual([]);
    expect(view.presentInvoiceUrl).toHaveBeenLastCalledWith('https://pay.stripe.com/invoice/in_1QaZ/pdf');

    await new CommandBillingInvoice(context, view).execute({ ref: 'WLD-2026-0187' });
    expect(calls.list).toEqual([{ limit: 50, before: '' }, { limit: 50, before: 'in_c' }]);
    expect(calls.pdf[1]).toBe('in_d');

    await expect(new CommandBillingInvoice(context, view).execute({ ref: 'WLD-2025-0001' })).rejects.toThrow(new UserError('No invoice WLD-2025-0001.'));
  });

  it('stops after four pages of 50', async () => {
    const pages = [0, 1, 2, 3, 4].map((index) => ({ invoices: [invoice(`in_${index}`, `N-${index}`)], next: `in_${index + 1}` }));
    const { context, calls } = install({ status: status(), quotes: [], charges: [], invoicePages: pages });
    await expect(new CommandBillingInvoice(context, presenter()).execute({ ref: 'N-4' })).rejects.toThrow('No invoice N-4.');
    expect(calls.list).toHaveLength(4);
  });
});

describe('the billing context', () => {
  it('derives the hub address from the API endpoint', () => {
    expect(billingHubUrl('https://api.walde.ai')).toBe('https://hub.walde.ai/settings/billing');
    expect(billingHubUrl('https://api.gamma.walde.ai/')).toBe('https://hub.gamma.walde.ai/settings/billing');
    expect(billingHubUrl('http://localhost:3000')).toBe(DEFAULT_BILLING_HUB_URL);
    expect(billingHubUrl('not a url')).toBe(DEFAULT_BILLING_HUB_URL);
  });

  it('builds the admin client from the loaded configuration', async () => {
    const settings: WaldeAdminConfigData = {
      endpoint: 'https://api.beta.walde.ai', wsEndpoint: 'wss://ws', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory,
    };
    const billing = { kind: 'billing' };
    const usage = { kind: 'usage' };
    vi.mocked(MakeWaldeAdmin).mockReturnValue({ billing: () => billing, usage: () => usage } as unknown as WaldeAdmin);
    const context = await openBillingContext({
      credentialsProvider: {} as CredentialsProvider,
      configLoader: { execute: async () => new Config(settings) } as unknown as ILoadConfig,
    });
    expect(context.billing).toBe(billing);
    expect(context.usage).toBe(usage);
    expect(context.hubUrl).toBe('https://hub.beta.walde.ai/settings/billing');
    expect(context.mintRequestId()).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(vi.mocked(MakeWaldeAdmin).mock.calls[0]?.[0]).toMatchObject({ endpoint: 'https://api.beta.walde.ai', clientId: 'c', region: 'eu-central-1' });
  });
});

describe('walde billing pay (spec-04)', () => {
  const PREVIEW = {
    kind: 'restart', productName: 'Pro', periodStart: '2027-02-02T10:14:00.000Z', periodEnd: '2027-03-02T10:14:00.000Z',
    lines: [{ kind: 'plan', netEurcent: 15000 }, { kind: 'usage', netEurcent: 1900 }],
    tax: { treatment: 'standard', ratePercent: '23', eurcent: 3887 }, dueEurcent: 20787,
  };
  const PAID_OUT = { outcome: 'paid', clientSecret: '', declineCode: '' };

  it('previews, asks, and pays the quoted due', async () => {
    const { context, calls } = install({ status: status(), quotes: [], charges: [], previews: [PREVIEW], settlements: [PAID_OUT] });
    const view = presenter();
    await new CommandBillingPay(context, view).execute({});
    expect(view.presentSettlementPreview).toHaveBeenCalledWith(PREVIEW);
    expect(view.confirmSettlement).toHaveBeenCalledWith(20787);
    expect(calls.settle).toEqual([{ dueEurcent: 20787 }]);
    expect(view.presentSettled).toHaveBeenCalledWith(20787);
  });

  it('a declined prompt pays nothing; --yes skips it', async () => {
    const declined = install({ status: status(), quotes: [], charges: [], previews: [PREVIEW], settlements: [PAID_OUT] });
    await new CommandBillingPay(declined.context, presenter({ pay: [false] })).execute({});
    expect(declined.calls.settle).toEqual([]);
    const yes = install({ status: status(), quotes: [], charges: [], previews: [PREVIEW], settlements: [PAID_OUT] });
    const view = presenter({ pay: [false] });
    await new CommandBillingPay(yes.context, view).execute({ yes: true });
    expect(view.confirmSettlement).not.toHaveBeenCalled();
    expect(yes.calls.settle).toEqual([{ dueEurcent: 20787 }]);
  });

  it.each(['Nothing is overdue.', 'Nothing is left to pay. The overdue notice goes away by itself.'])('with nothing to pay it prints the sentence of the API and exits 0: %s', async (sentence) => {
    const { context } = install({ status: status(), quotes: [], charges: [], previews: [new WaldeBillingError('nothing-overdue', sentence)] });
    const view = presenter();
    await new CommandBillingPay(context, view).execute({});
    expect(view.presentNothingToPay).toHaveBeenCalledWith(sentence);
  });

  it('a moved due previews once more and asks again', async () => {
    const moved = { ...PREVIEW, dueEurcent: 21000 };
    const { context, calls } = install({
      status: status(), quotes: [], charges: [], previews: [PREVIEW, moved],
      settlements: [new WaldeBillingError('due-changed', 'The amount due changed. Check the new amount.'), PAID_OUT],
    });
    const view = presenter();
    await new CommandBillingPay(context, view).execute({});
    expect(calls.settle).toEqual([{ dueEurcent: 20787 }, { dueEurcent: 21000 }]);
    expect(view.presentSettled).toHaveBeenCalledWith(21000);
  });

  it('requires-action points to the hub; a decline prints spec-02\'s line', async () => {
    const bank = install({ status: status(), quotes: [], charges: [], previews: [PREVIEW], settlements: [{ outcome: 'requires-action', clientSecret: 'pi_s', declineCode: '' }] });
    await expect(new CommandBillingPay(bank.context, presenter()).execute({ yes: true })).rejects.toThrow(
      `Your bank needs you to confirm this payment: ${HUB}`,
    );
    const declined = install({ status: status(), quotes: [], charges: [], previews: [PREVIEW], settlements: [{ outcome: 'declined', clientSecret: '', declineCode: 'insufficient_funds' }] });
    const error = await new CommandBillingPay(declined.context, presenter()).execute({ yes: true }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(WaldeBillingError);
    expect((error as WaldeBillingError).message).toBe('Card declined: insufficient funds. Nothing was charged.');
  });
});
