import { WaldeBillingError, ok } from '@walde.ai/sdk';
import type { BillingCatalogPlan, BillingPlan, BillingStatus } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { payWithSavedCard } from './billing-charge';
import {
  BillingCommandContext,
  requireBillingDetails,
  requireSavedCard,
  requireStripePlan,
  resolveBilling,
} from './billing-command-context';

export interface CommandBillingPlanOptions {
  readonly productId: string;
  /** Answers every prompt yes. */
  readonly yes?: boolean;
  /** Answers the terms prompt yes. */
  readonly acceptTerms?: boolean;
}

/**
 * `walde billing plan <productId>`: subscribes without a plan, upgrades now
 * to a dearer plan (paid with the saved card, prorated to the renewal), and
 * schedules a cheaper one for the renewal. A plan staff manage, a scheduled
 * cancellation, missing details, or no card refuse before anything is
 * quoted, with the sentences the platform would answer.
 */
export class CommandBillingPlan {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(options: CommandBillingPlanOptions): Promise<void> {
    const status = await resolveBilling(this.context.billing.status());
    const catalog = await resolveBilling(this.context.billing.catalog());
    const target = catalog.plans.find((plan) => plan.productId === options.productId);
    if (target === undefined) {
      throw new UserError(`No plan ${options.productId}. Plans: ${catalog.plans.map((plan) => plan.productId).join(', ')}.`);
    }
    requireStripePlan(status);
    const current = status.plan;
    if (current === null) {
      await this.charge(status, target, catalog.termsUrl, options, 'subscribe');
      return;
    }
    if (current.productId === target.productId && current.priceId === target.priceId) {
      throw new UserError(`${current.name} is your plan.`);
    }
    if (status.scheduledChange?.kind === 'cancel') {
      throw new WaldeBillingError('cancellation-scheduled', `Keep ${current.name} first.`);
    }
    if (target.amountEurcent > current.amountEurcent) {
      await this.charge(status, target, catalog.termsUrl, options, 'change');
      return;
    }
    await this.downgrade(current, target, options);
  }

  private async charge(
    status: BillingStatus,
    target: BillingCatalogPlan,
    termsUrl: string,
    options: CommandBillingPlanOptions,
    kind: 'subscribe' | 'change',
  ): Promise<void> {
    requireBillingDetails(status);
    const card = requireSavedCard(status);
    const plan = this.context.billing.plan();
    const paid = await payWithSavedCard(this.context, this.presenter, {
      quote: { kind, productId: target.productId, priceId: target.priceId, quantity: 0 },
      title: kind === 'subscribe' ? target.name : `Upgrade to ${target.name}`,
      totalLabel: 'Due today',
      card,
      consumer: status.details.customerType === 'consumer',
      termsUrl,
      yes: options.yes === true,
      acceptTerms: options.acceptTerms === true,
      pay: async ({ expectedTotalEurcent, termsAccepted, requestId }) => {
        if (kind === 'subscribe') {
          return await plan.subscribe({
            productId: target.productId,
            priceId: target.priceId,
            paymentMethod: { kind: 'saved' },
            expectedTotalEurcent,
            termsAccepted,
            requestId,
          }).resolve();
        }
        const changed = await plan.change({ productId: target.productId, priceId: target.priceId, expectedTotalEurcent, termsAccepted, requestId }).resolve();
        return changed.isOk() ? ok(changed.unwrap().payment) : changed;
      },
    });
    if (paid) {
      this.presenter.presentPlanActive(target.name);
    }
  }

  private async downgrade(current: BillingPlan, target: BillingCatalogPlan, options: CommandBillingPlanOptions): Promise<void> {
    if (options.yes !== true && !(await this.presenter.confirmDowngrade(target.name, current.periodEnd))) {
      return;
    }
    await resolveBilling(this.context.billing.plan().change({
      productId: target.productId,
      priceId: target.priceId,
      expectedTotalEurcent: 0,
      termsAccepted: false,
      requestId: this.context.mintRequestId(),
    }));
    this.presenter.presentDowngradeScheduled(target.name, current.periodEnd);
  }
}
