import { MakeWaldeAdmin, WaldeBillingError, mintBillingRequestId } from '@walde.ai/sdk';
import type {
  BillingFuture,
  BillingPaymentMethod,
  BillingStatus,
  CredentialsProvider,
  Result,
  UsageFuture,
  UsageSummary,
  WaldeError,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { BillingCredits } from '@/cli/domain/ports/presenters/i-billing-presenter';

export interface BillingCommandDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly configLoader: ILoadConfig;
}

/** What every `walde billing` interactor acts through: the signed-in tenant's billing and usage chains, and the hub's Billing page. */
export interface BillingCommandContext {
  readonly billing: BillingFuture;
  readonly usage: UsageFuture;
  /** The Billing page of the environment's hub, where cards are entered and payments confirmed. */
  readonly hubUrl: string;
  /** Mints the `requestId` of one charge. */
  readonly mintRequestId: () => string;
}

/** The Billing page of Production's hub: the address when the endpoint names no `api.` host. */
export const DEFAULT_BILLING_HUB_URL = 'https://hub.walde.ai/settings/billing';

/**
 * The hub's Billing page of the environment the endpoint belongs to: the
 * API host `api.<domain>` serves the hub at `hub.<domain>` (`api.walde.ai`
 * and `hub.walde.ai`, `api.gamma.walde.ai` and `hub.gamma.walde.ai`).
 */
export function billingHubUrl(endpoint: string): string {
  try {
    const url = new URL(endpoint);
    if (url.hostname.startsWith('api.')) {
      return `${url.protocol}//hub.${url.hostname.slice('api.'.length)}/settings/billing`;
    }
  } catch {
    // An endpoint that is not a URL falls back to the default.
  }
  return DEFAULT_BILLING_HUB_URL;
}

/** Builds the admin client from the loaded configuration, as every command does, and the hub address beside it. */
export async function openBillingContext(deps: BillingCommandDependencies): Promise<BillingCommandContext> {
  const config = await deps.configLoader.execute();
  const walde = MakeWaldeAdmin({
    credentialsProvider: deps.credentialsProvider,
    endpoint: config.settings.endpoint,
    clientId: config.settings.clientId,
    region: config.settings.region,
    s3ClientFactory: config.s3ClientFactory,
  });
  return {
    billing: walde.billing(),
    usage: walde.usage(),
    hubUrl: billingHubUrl(config.settings.endpoint),
    mintRequestId: () => mintBillingRequestId(),
  };
}

/**
 * A charge Stripe asked the bank to authenticate (3D Secure). The CLI
 * cannot complete it, so it abandoned the payment and points to the hub;
 * the presenter adds the hub address.
 */
export class BillingBankConfirmationError extends UserError {
  constructor() {
    super('Your bank asks to confirm this payment. Pay in the hub. Nothing was charged.');
  }
}

/** The value of a billing leaf, or its `WaldeError` thrown for the runner to print. */
export async function resolveBilling<T>(future: { resolve(): Promise<Result<T, WaldeError>> }): Promise<T> {
  const result = await future.resolve();
  if (result.isErr()) {
    throw result.unwrapErr();
  }
  return result.unwrap();
}

/** The usage summary, its refusal thrown as a `UserError`. */
export async function readUsageSummary(context: BillingCommandContext): Promise<UsageSummary> {
  const result = await context.usage.summary().resolve();
  if (result.isErr()) {
    throw new UserError(result.unwrapErr());
  }
  return result.unwrap();
}

/** The credits figures of `walde billing status`: the plan's remaining credits, what the plan includes, and the purchased ones. */
export function billingCredits(status: BillingStatus, usage: UsageSummary): BillingCredits {
  return {
    availableMicroCredits: usage.includedMicroCredits + usage.purchasedMicroCredits,
    planMicroCredits: usage.includedMicroCredits,
    planIncludedMicroCredits: status.plan?.includedMicroCredits ?? 0,
    purchasedMicroCredits: usage.purchasedMicroCredits,
  };
}

/** Refuses a charge before the details exist, as the server would (`billing/details-missing`). */
export function requireBillingDetails(status: BillingStatus): void {
  if (!status.details.configured) {
    throw new WaldeBillingError('details-missing', 'Add billing details first.');
  }
}

/** The saved card a CLI charge pays with, or the refusal the server would answer (`billing/card-required`). */
export function requireSavedCard(status: BillingStatus): BillingPaymentMethod {
  if (status.paymentMethod === null) {
    throw new WaldeBillingError('card-required', 'Add a card first.');
  }
  return status.paymentMethod;
}

/** Refuses a plan write on a subscription staff manage, as the server would (`billing/plan-managed`). */
export function requireStripePlan(status: BillingStatus): void {
  if (status.plan?.managedBy === 'staff') {
    throw new WaldeBillingError('plan-managed', 'Contact support to change your plan.');
  }
}
