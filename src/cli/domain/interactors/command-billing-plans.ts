import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingCommandContext, resolveBilling } from './billing-command-context';

export interface CommandBillingPlansOptions {
  /** Prints the catalog as the SDK answers it. */
  readonly json?: boolean;
}

/** `walde billing plans`: the plans the storefront sells, the plan in force marked. */
export class CommandBillingPlans {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(options: CommandBillingPlansOptions): Promise<void> {
    const catalog = await resolveBilling(this.context.billing.catalog());
    if (options.json === true) {
      this.presenter.presentJson(catalog);
      return;
    }
    const status = await resolveBilling(this.context.billing.status());
    this.presenter.presentPlans(catalog, status.plan);
  }
}
