import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingCommandContext, resolveBilling } from './billing-command-context';

/** How many invoices `walde billing invoices` lists without `--limit`. */
export const BILLING_INVOICES_DEFAULT_LIMIT = 24;

export interface CommandBillingInvoicesOptions {
  /** `--limit` as typed; the SDK refuses anything but an integer from 1 to 50. */
  readonly limit?: string;
  /** The `next` of the previous page. */
  readonly before?: string;
  readonly json?: boolean;
}

/** `walde billing invoices`: the paid invoices, newest first. */
export class CommandBillingInvoices {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(options: CommandBillingInvoicesOptions): Promise<void> {
    const limit = options.limit === undefined
      ? BILLING_INVOICES_DEFAULT_LIMIT
      : options.limit.trim() === '' ? Number.NaN : Number(options.limit);
    const page = await resolveBilling(this.context.billing.invoices().list({ limit, before: options.before ?? '' }));
    if (options.json === true) {
      this.presenter.presentJson(page);
      return;
    }
    this.presenter.presentInvoices(page);
  }
}
