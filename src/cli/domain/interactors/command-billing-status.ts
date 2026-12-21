import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingCommandContext, billingCredits, readUsageSummary, resolveBilling } from './billing-command-context';

export interface CommandBillingStatusOptions {
  /** Prints the SDK's answer with the credits figures as `credits`. */
  readonly json?: boolean;
}

/**
 * `walde billing status`: the plan, what happens at the renewal, the
 * credits (read from `admin.usage().summary()`, as the hub's page does), and
 * the card; while something is overdue, the hub strip's line first (spec-04).
 */
export class CommandBillingStatus {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(options: CommandBillingStatusOptions): Promise<void> {
    const status = await resolveBilling(this.context.billing.status());
    const usage = await readUsageSummary(this.context);
    const credits = billingCredits(status, usage);
    // Spec-04: the standing, read beside the status; a platform without the
    // route (or any refusal) leaves the status as it was.
    const standingRead = await this.context.billing.standing().resolve();
    const standing = standingRead.isOk() ? standingRead.unwrap() : null;
    if (options.json === true) {
      this.presenter.presentJson({ ...status, credits, ...(standing === null ? {} : { standing }) });
      return;
    }
    this.presenter.presentStatus(status, credits, standing);
  }
}
