import { UserError } from '@/cli/domain/exceptions';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';

import { BillingCommandContext, resolveBilling } from './billing-command-context';

/** The invoices `walde billing invoice <number>` reads at most to find a number: four pages of 50. */
export const BILLING_INVOICE_SEARCH_PAGES = 4;
const BILLING_INVOICE_SEARCH_PAGE_SIZE = 50;

/** A Stripe invoice or credit note id, which the command reads directly. */
const INVOICE_ID_PATTERN = /^(in|cn)_/;

export interface CommandBillingInvoiceOptions {
  /** An invoice number (`WLD-2026-0187`) or an invoice id (`in_1Q...`). */
  readonly ref: string;
}

/** `walde billing invoice <number>`: prints the invoice's PDF address, read from Stripe now. */
export class CommandBillingInvoice {
  constructor(
    private readonly context: BillingCommandContext,
    private readonly presenter: IBillingPresenter,
  ) {}

  async execute(options: CommandBillingInvoiceOptions): Promise<void> {
    const ref = options.ref.trim();
    const invoiceId = INVOICE_ID_PATTERN.test(ref) ? ref : await this.findByNumber(ref);
    const url = await resolveBilling(this.context.billing.invoice({ invoiceId }).pdfUrl());
    this.presenter.presentInvoiceUrl(url);
  }

  private async findByNumber(number: string): Promise<string> {
    let before = '';
    for (let page = 0; page < BILLING_INVOICE_SEARCH_PAGES; page++) {
      const listed = await resolveBilling(this.context.billing.invoices().list({ limit: BILLING_INVOICE_SEARCH_PAGE_SIZE, before }));
      const found = listed.invoices.find((invoice) => invoice.number === number);
      if (found !== undefined) {
        return found.invoiceId;
      }
      if (listed.next === '') {
        break;
      }
      before = listed.next;
    }
    throw new UserError(`No invoice ${number}.`);
  }
}
