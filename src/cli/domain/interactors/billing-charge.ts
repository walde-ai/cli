import { WaldeBillingError } from '@walde.ai/sdk';
import type { BillingPayment, BillingPaymentMethod, BillingQuote, BillingQuoteInput, Result, WaldeError } from '@walde.ai/sdk';

import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingBankConfirmationError, BillingCommandContext, resolveBilling } from './billing-command-context';

/** One charge of `walde billing plan` or `walde billing buy`, paid with the saved card. */
export interface SavedCardCharge {
  readonly quote: BillingQuoteInput;
  /** The quote block's heading: `Pro`, `Upgrade to Pro`, or `null` for credits. */
  readonly title: string | null;
  /** `Due today` or `Total`. */
  readonly totalLabel: string;
  readonly card: BillingPaymentMethod;
  /** A consumer accepts the terms before paying. */
  readonly consumer: boolean;
  readonly termsUrl: string;
  /** Answers every prompt yes. */
  readonly yes: boolean;
  /** Answers the terms prompt yes. */
  readonly acceptTerms: boolean;
  /** Sends the charge for the quoted total; a `null` payment needed none. */
  readonly pay: (input: { expectedTotalEurcent: number; termsAccepted: boolean; requestId: string }) =>
    Promise<Result<BillingPayment | null, WaldeError>>;
}

/**
 * Quotes, prints the block, asks for the terms (a consumer) and the payment,
 * and pays with the saved card. Answers `false` when a prompt is declined,
 * so nothing was charged. A `total-changed` refusal (the invoice's total
 * moved since the quote; nothing was charged) quotes again once and asks
 * again with the new figures, under a new request id. A payment the bank
 * must authenticate is abandoned, so nothing stays open, and refused with a
 * {@link BillingBankConfirmationError}.
 */
export async function payWithSavedCard(
  context: BillingCommandContext,
  presenter: IBillingPresenter,
  charge: SavedCardCharge,
): Promise<boolean> {
  let termsAccepted: boolean | null = null;
  for (let attempt = 0; ; attempt++) {
    const quote: BillingQuote = await resolveBilling(context.billing.quote(charge.quote));
    presenter.presentQuote({ title: charge.title, quote, totalLabel: charge.totalLabel });
    if (termsAccepted === null) {
      termsAccepted = !charge.consumer ? false : charge.yes || charge.acceptTerms || await presenter.confirmTerms(charge.termsUrl);
      if (charge.consumer && !termsAccepted) {
        return false;
      }
    }
    if (!charge.yes && !(await presenter.confirmPayment(quote.totalEurcent, charge.card))) {
      return false;
    }
    const result = await charge.pay({
      expectedTotalEurcent: quote.totalEurcent,
      termsAccepted,
      requestId: context.mintRequestId(),
    });
    if (result.isErr()) {
      const error = result.unwrapErr();
      if (attempt === 0 && error instanceof WaldeBillingError && error.reason === 'total-changed') {
        continue;
      }
      throw error;
    }
    const payment = result.unwrap();
    if (payment !== null && payment.status === 'requires-action') {
      await context.billing.payment({ paymentId: payment.paymentId }).abandon().resolve();
      throw new BillingBankConfirmationError();
    }
    return true;
  }
}
