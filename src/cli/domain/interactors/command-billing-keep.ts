import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingCommandContext, resolveBilling } from './billing-command-context';

/** `walde billing keep`: clears a scheduled cancellation or downgrade, so the plan in force renews. */
export class CommandBillingKeep {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(): Promise<void> {
    const after = await resolveBilling(this.context.billing.plan().keep());
    const plan = after.plan;
    if (plan === null) {
      return;
    }
    this.presenter.presentKept(plan.name, after.renewal?.at ?? plan.periodEnd);
  }
}
