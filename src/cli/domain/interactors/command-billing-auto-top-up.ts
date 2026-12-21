import { WaldeBillingError } from '@walde.ai/sdk';
import type { AutoTopUp, AutoTopUpSettings, AutoTopUpSettingsInput } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingCommandContext, resolveBilling } from './billing-command-context';

const ONE_CREDIT = 1_000_000;
/** The largest amount one top-up buys (the API's `AUTO_TOP_UP_MAX_AMOUNT_CREDITS`). */
const MAX_AMOUNT_CREDITS = 100;
/** The largest monthly limit (the API's `AUTO_TOP_UP_MAX_LIMIT_EURCENT`). */
const MAX_LIMIT_EURCENT = 1_000_000;

/**
 * A refusal `walde billing auto-top-up` prints as the hub's sentence alone
 * (`Minimum 1 credit`, `At least 307.50 EUR, one top-up`), without the
 * `Error:` prefix, and exits 1.
 */
export class AutoTopUpRefusal extends UserError {}

/** `307.50 EUR`, `10,000.00 EUR`: two decimals, a comma between thousands. */
export function formatAutoTopUpEur(eurcent: number): string {
  const whole = Math.floor(eurcent / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${whole}.${String(eurcent % 100).padStart(2, '0')} EUR`;
}

/** `1`, `1.5`, `0.25`: a micro-credit figure as credits, at most two decimals, trailing zeros dropped. */
export function formatAutoTopUpCredits(microCredits: number): string {
  return String(Number((microCredits / ONE_CREDIT).toFixed(2)));
}

/** `1 credit`, `1.5 credits`: "credit" only for exactly one. */
export function creditsWord(microCredits: number): string {
  return `${formatAutoTopUpCredits(microCredits)} ${microCredits === ONE_CREDIT ? 'credit' : 'credits'}`;
}

/** A decimal flag as an integer of `10^decimals` units; `null` when it is not a number of at most `decimals` decimals. */
export function parseDecimalFlag(text: string, decimals: number): number | null {
  const match = new RegExp(`^(\\d+)(?:\\.(\\d{1,${decimals}}))?$`).exec(text.trim());
  if (match === null) return null;
  const value = Number(match[1]) * 10 ** decimals + Number((match[2] ?? '').padEnd(decimals, '0') || '0');
  return Number.isSafeInteger(value) ? value : null;
}

export interface AutoTopUpSetFlags {
  readonly below: string;
  readonly buy: string;
  readonly limit: string;
}

/**
 * `walde billing auto-top-up` (spec issues/2026-12-19-stripe-billing,
 * spec-03): shows the settings and the state, sets all three values and
 * turns it on, turns it on with the stored values, and turns it off. The
 * decimal flags become micro-credits and eurcent here; the API's refusals
 * become the hub's sentences.
 */
export class CommandBillingAutoTopUp {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async show(): Promise<void> {
    const read = await resolveBilling(this.context.billing.autoTopUp().get());
    this.presenter.presentAutoTopUp(read, this.context.hubUrl);
  }

  async set(flags: AutoTopUpSetFlags): Promise<void> {
    const threshold = parseDecimalFlag(flags.below, 2);
    if (threshold === null) throw new UserError('--below must be a number of credits with at most two decimals.');
    const limit = parseDecimalFlag(flags.limit, 2);
    if (limit === null) throw new UserError('--limit must be an amount in EUR with at most two decimals.');
    const amount = parseDecimalFlag(flags.buy, 2);
    if (amount === null) throw new UserError('--buy must be a whole number of credits.');
    if (amount % 100 !== 0) throw new AutoTopUpRefusal('Whole credits only');
    await this.save({
      enabled: true,
      thresholdMicroCredits: threshold * (ONE_CREDIT / 100),
      amountCredits: amount / 100,
      monthlyLimitEurcent: limit,
    });
  }

  async on(): Promise<void> {
    const read = await resolveBilling(this.context.billing.autoTopUp().get());
    await this.save({ ...read.settings, enabled: true });
  }

  async off(): Promise<void> {
    const read = await resolveBilling(this.context.billing.autoTopUp().get());
    if (read.state.status === 'off' && read.settings.monthlyLimitEurcent === 0) {
      // Never set up: nothing to write, and the empty limit would not validate.
      this.presenter.presentAutoTopUpOff();
      return;
    }
    await this.save({ ...read.settings, enabled: false });
  }

  private async save(input: AutoTopUpSettingsInput): Promise<void> {
    const amountRefusal = amountSentence(input.amountCredits);
    if (amountRefusal !== null) throw new AutoTopUpRefusal(amountRefusal);
    let saved: AutoTopUp;
    try {
      saved = await resolveBilling(this.context.billing.autoTopUp().set(input));
    } catch (error) {
      throw refusalOf(error, input, this.context.hubUrl);
    }
    if (input.enabled) {
      this.presenter.presentAutoTopUpOn(saved.settings);
    } else {
      this.presenter.presentAutoTopUpOff();
    }
  }
}

function amountSentence(amountCredits: number): string | null {
  if (amountCredits < 1) return 'At least 1 credit';
  if (amountCredits > MAX_AMOUNT_CREDITS) return `At most ${MAX_AMOUNT_CREDITS} credits`;
  return null;
}

/** The hub's sentence for an API refusal of a save; any other error is returned untouched. */
export function refusalOf(error: unknown, input: AutoTopUpSettings, hubUrl: string): unknown {
  if (!(error instanceof WaldeBillingError)) return error;
  const details = (error as { details?: Record<string, unknown> }).details ?? {};
  const bound = (key: string): number | null => (typeof details[key] === 'number' ? details[key] as number : null);
  switch (error.reason) {
    case 'auto-top-up-threshold':
      return new AutoTopUpRefusal(`Minimum ${creditsWord(bound('minimumThresholdMicroCredits') ?? ONE_CREDIT)}`);
    case 'auto-top-up-amount':
      return new AutoTopUpRefusal(amountSentence(input.amountCredits) ?? 'Whole credits only');
    case 'auto-top-up-limit': {
      const maximum = bound('maximumEurcent') ?? MAX_LIMIT_EURCENT;
      if (input.monthlyLimitEurcent > maximum) return new AutoTopUpRefusal(`At most ${formatAutoTopUpEur(maximum)}`);
      const minimum = bound('minimumEurcent');
      return new AutoTopUpRefusal(minimum === null ? error.message : `At least ${formatAutoTopUpEur(minimum)}, one top-up`);
    }
    case 'card-required':
      return new AutoTopUpRefusal(`Add a card first: ${hubUrl}`);
    default:
      return error;
  }
}
