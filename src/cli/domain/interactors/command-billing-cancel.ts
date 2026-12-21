import { UserError } from '@/cli/domain/exceptions';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingCommandContext, requireStripePlan, resolveBilling } from './billing-command-context';

export interface CommandBillingCancelOptions {
  /** Skips the confirmation. */
  readonly yes?: boolean;
}

/** `walde billing cancel`: the plan ends at the period end; `walde billing keep` undoes it before then. */
export class CommandBillingCancel {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(options: CommandBillingCancelOptions): Promise<void> {
    const status = await resolveBilling(this.context.billing.status());
    const plan = status.plan;
    if (plan === null) {
      throw new UserError('You have no plan.');
    }
    requireStripePlan(status);
    if (options.yes !== true && !(await this.presenter.confirmCancel(plan.name, plan.periodEnd))) {
      return;
    }
    const after = await resolveBilling(this.context.billing.plan().cancel());
    const endsAt = after.scheduledChange?.kind === 'cancel' ? after.scheduledChange.at : plan.periodEnd;
    this.presenter.presentCancelScheduled(plan.name, endsAt);
  }
}
