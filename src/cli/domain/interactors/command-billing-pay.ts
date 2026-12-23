import { WaldeBillingError } from '@walde.ai/sdk';
import type { BillingSettlementPreview } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingCommandContext, resolveBilling } from './billing-command-context';

export interface CommandBillingPayOptions {
  /** Answers the payment prompt yes. */
  readonly yes?: boolean;
}

/**
 * A settlement the command cannot finish here: the bank asks to confirm
 * it (the sentence names the hub's Billing page). It prints as its
 * sentence alone, without `Error:`, and exits 1.
 */
export class SettlementRefusal extends UserError {}

/** Stripe's decline codes the hub and the API phrase (spec-02's decision 12). */
const DECLINE_PHRASES: Readonly<Record<string, string>> = {
  insufficient_funds: 'insufficient funds',
  expired_card: 'card expired',
  incorrect_cvc: 'wrong security code',
  card_velocity_exceeded: 'limit reached',
  processing_error: 'processing error',
};

/** spec-02's decline line: `Card declined: insufficient funds. Nothing was charged.`, or without a phrase for another code. */
export function declineSentenceOf(declineCode: string): string {
  const phrase = Object.prototype.hasOwnProperty.call(DECLINE_PHRASES, declineCode) ? DECLINE_PHRASES[declineCode] : '';
  return phrase === '' ? 'Card declined. Nothing was charged.' : `Card declined: ${phrase}. Nothing was charged.`;
}

/**
 * `walde billing pay` (spec issues/2026-12-19-stripe-billing, spec-04):
 * previews what is overdue, asks unless `--yes`, and pays it with the
 * saved card. A restart voids the unpaid renewal and starts a fresh period
 * today. With nothing to pay it prints the API's sentence, which says whether
 * nothing is overdue or the credits have covered it, and exits 0; a due that
 * moved since the preview previews once more and asks again.
 */
export class CommandBillingPay {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(options: CommandBillingPayOptions): Promise<void> {
    const settle = this.context.billing.settle();
    for (let attempt = 0; ; attempt++) {
      const previewed = await settle.preview().resolve();
      if (previewed.isErr()) {
        const error = previewed.unwrapErr();
        if (error instanceof WaldeBillingError && error.reason === 'nothing-overdue') {
          this.presenter.presentNothingToPay(error.message);
          return;
        }
        throw error;
      }
      const preview: BillingSettlementPreview = previewed.unwrap();
      this.presenter.presentSettlementPreview(preview);
      if (options.yes !== true && !(await this.presenter.confirmSettlement(preview.dueEurcent))) {
        return;
      }
      const paid = await settle.pay({ dueEurcent: preview.dueEurcent }).resolve();
      if (paid.isErr()) {
        const error = paid.unwrapErr();
        if (attempt === 0 && error instanceof WaldeBillingError && error.reason === 'due-changed') {
          continue;
        }
        throw error;
      }
      const payment = await resolveBilling({ resolve: async () => paid });
      switch (payment.outcome) {
        case 'paid':
          this.presenter.presentSettled(preview.dueEurcent);
          return;
        case 'requires-action':
          throw new SettlementRefusal(`Your bank needs you to confirm this payment: ${this.context.hubUrl}`);
        case 'declined':
          throw new WaldeBillingError('card-declined', declineSentenceOf(payment.declineCode));
      }
    }
  }
}
