import { WaldeBillingError } from '@walde.ai/sdk';

import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { payWithSavedCard } from './billing-charge';
import { BillingCommandContext, requireBillingDetails, requireSavedCard, resolveBilling } from './billing-command-context';

export interface CommandBillingBuyOptions {
  /** The `<quantity>` argument as typed. */
  readonly quantity: string;
  /** Answers every prompt yes. */
  readonly yes?: boolean;
  /** Answers the terms prompt yes. */
  readonly acceptTerms?: boolean;
}

/** `walde billing buy <quantity>`: buys whole credits with the saved card. */
export class CommandBillingBuy {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(options: CommandBillingBuyOptions): Promise<void> {
    const status = await resolveBilling(this.context.billing.status());
    const catalog = await resolveBilling(this.context.billing.catalog());
    const max = catalog.credit.maxQuantity;
    const quantity = /^\d+$/.test(options.quantity.trim()) ? Number(options.quantity.trim()) : Number.NaN;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > max) {
      throw new WaldeBillingError('quantity', `Buy between 1 and ${max} credits.`);
    }
    requireBillingDetails(status);
    const card = requireSavedCard(status);
    const credits = this.context.billing.credits();
    const paid = await payWithSavedCard(this.context, this.presenter, {
      quote: { kind: 'credits', productId: '', priceId: '', quantity },
      title: null,
      totalLabel: 'Total',
      card,
      consumer: status.details.customerType === 'consumer',
      termsUrl: catalog.termsUrl,
      yes: options.yes === true,
      acceptTerms: options.acceptTerms === true,
      pay: async ({ expectedTotalEurcent, termsAccepted, requestId }) => await credits.buy({
        quantity,
        paymentMethod: { kind: 'saved' },
        expectedTotalEurcent,
        termsAccepted,
        requestId,
      }).resolve(),
    });
    if (paid) {
      this.presenter.presentCreditsAdded(quantity);
    }
  }
}
