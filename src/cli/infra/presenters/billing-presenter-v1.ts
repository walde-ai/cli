import { createInterface } from 'node:readline/promises';

import { WaldeBillingError } from '@walde.ai/sdk';
import type {
  AutoTopUp,
  AutoTopUpSettings,
  BillingCatalog,
  BillingCatalogPlan,
  BillingInvoicesPage,
  BillingPaymentMethod,
  BillingPlan,
  BillingQuoteLine,
  BillingQuoteTax,
  BillingSettlementPreview,
  BillingStanding,
  BillingStatus,
} from '@walde.ai/sdk';

import { CancellationError, UserError } from '@/cli/domain/exceptions';
import { BillingBankConfirmationError } from '@/cli/domain/interactors/billing-command-context';
import { SettlementRefusal } from '@/cli/domain/interactors/command-billing-pay';
import {
  AutoTopUpRefusal,
  creditsWord,
  formatAutoTopUpEur,
} from '@/cli/domain/interactors/command-billing-auto-top-up';
import type { BillingCredits, BillingQuoteView, IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';
import { accessHintOf } from '@/cli/domain/utils/access-hint';

import { CliTheme } from './cli-theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The width the labels of `walde billing status` are padded to. */
const STATUS_LABEL_WIDTH = 10;
/** The smallest width of a quote line after its indent: label, at least four spaces, amount. */
const QUOTE_WIDTH = 30;
const QUOTE_GAP = 4;
/** The smallest widths of the invoice columns, header and gap included. */
const INVOICE_WIDTHS = { date: 14, number: 17, description: 41, total: 13 } as const;

const CARD_BRANDS: Readonly<Record<string, string>> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  discover: 'Discover',
  diners: 'Diners Club',
  jcb: 'JCB',
  unionpay: 'UnionPay',
  cartes_bancaires: 'Cartes Bancaires',
};

const ONE_CREDIT = 1_000_000;

/** The options of the formatters: the time zone dates print in, the machine's own by default. */
export interface BillingFormatOptions {
  readonly timeZone?: string;
}

/** `184.50 EUR`; a credit note is negative. */
export function formatEur(eurcent: number): string {
  const sign = eurcent < 0 ? '-' : '';
  const absolute = Math.abs(eurcent);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')} EUR`;
}

interface DayParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

function dayParts(ms: number, timeZone: string | undefined): DayParts {
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: 'numeric', day: 'numeric',
    ...(timeZone !== undefined ? { timeZone } : {}),
  }).formatToParts(new Date(ms));
  const part = (type: string): number => Number(parts.find((candidate) => candidate.type === type)?.value ?? '0');
  return { year: part('year'), month: part('month'), day: part('day') };
}

/** `19 Jan 2027` in the machine's local time. */
export function formatBillingDate(ms: number, timeZone?: string): string {
  const { year, month, day } = dayParts(ms, timeZone);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** `19 Jan` in the machine's local time. */
function formatShortDate(ms: number, timeZone?: string): string {
  const { month, day } = dayParts(ms, timeZone);
  return `${day} ${MONTHS[month - 1]}`;
}

/** `2 to 19 Jan` within a month, `28 Dec to 19 Jan` across months. */
function formatPeriod(startMs: number, endMs: number, timeZone?: string): string {
  const start = dayParts(startMs, timeZone);
  const end = dayParts(endMs, timeZone);
  const startText = start.month === end.month && start.year === end.year ? String(start.day) : formatShortDate(startMs, timeZone);
  return `${startText} to ${formatShortDate(endMs, timeZone)}`;
}

/** `7.74`: a micro-credit figure with two decimals. */
function formatCredits(microCredits: number): string {
  return (microCredits / ONE_CREDIT).toFixed(2);
}

/** `3`: a whole number of credits without decimals, else two. */
function formatCreditCount(microCredits: number): string {
  return microCredits % ONE_CREDIT === 0 ? String(microCredits / ONE_CREDIT) : formatCredits(microCredits);
}

/** `Visa ending 4242, expires 08/28`. */
export function formatCard(card: BillingPaymentMethod): string {
  const brand = CARD_BRANDS[card.brand] ?? (card.brand === '' ? 'Card' : `${card.brand.charAt(0).toUpperCase()}${card.brand.slice(1)}`);
  return `${brand} ending ${card.last4}, expires ${String(card.expMonth).padStart(2, '0')}/${String(card.expYear % 100).padStart(2, '0')}`;
}

function cardName(card: BillingPaymentMethod): string {
  return formatCard(card).split(',')[0] ?? '';
}

function statusLine(label: string, value: string): string {
  return `${label.padEnd(STATUS_LABEL_WIDTH)}${value}`;
}

/** `150.00 EUR a month + VAT`. */
function formatPlanPrice(plan: BillingCatalogPlan): string {
  return `${formatEur(plan.amountEurcent)} a month + VAT`;
}

/**
 * `walde billing status`: the plan, what happens at the renewal (a renewal,
 * a scheduled change, or the end), the credits, and the card.
 */
export function formatBillingStatus(status: BillingStatus, credits: BillingCredits, options: BillingFormatOptions = {}): string {
  const lines: string[] = [];
  const plan = status.plan;
  lines.push(statusLine('Plan', plan === null ? 'none' : `${plan.name}, ${formatPlanPrice(plan)}`));
  if (plan !== null) {
    const change = status.scheduledChange;
    if (change?.kind === 'cancel') {
      lines.push(statusLine('Ends', formatBillingDate(change.at, options.timeZone)));
    } else if (change?.kind === 'change') {
      const amount = status.renewal === null ? '' : `, ${formatEur(status.renewal.totalEurcent)} incl. VAT`;
      lines.push(statusLine('Changes', `to ${change.plan.name} on ${formatBillingDate(change.at, options.timeZone)}${amount}`));
    } else if (status.renewal !== null) {
      lines.push(statusLine('Renews', `${formatBillingDate(status.renewal.at, options.timeZone)}, ${formatEur(status.renewal.totalEurcent)} incl. VAT`));
    }
  }
  const parts: string[] = [];
  if (plan !== null && credits.planIncludedMicroCredits > 0) {
    parts.push(`plan ${formatCredits(credits.planMicroCredits)} of ${formatCreditCount(credits.planIncludedMicroCredits)}`);
  }
  parts.push(`purchased ${formatCredits(credits.purchasedMicroCredits)}`);
  lines.push(statusLine('Credits', `${formatCredits(credits.availableMicroCredits)} available (${parts.join(', ')})`));
  lines.push(statusLine('Card', status.paymentMethod === null ? 'none' : formatCard(status.paymentMethod)));
  return lines.join('\n');
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** `1M`, `500K`, `1.5M`: a request count. */
function formatCount(count: number): string {
  const compact = (value: number, suffix: string): string => `${Number.isInteger(value) ? value : Number(value.toFixed(1))}${suffix}`;
  if (count >= 1_000_000) return compact(count / 1_000_000, 'M');
  if (count >= 1_000) return compact(count / 1_000, 'K');
  return String(count);
}

/** The platform allowances in the plan table's order, each with its phrase. */
const ALLOWANCE_PHRASES: ReadonlyArray<{ category: string; unit: string; phrase: (amount: number) => string }> = [
  { category: 'project', unit: 'months', phrase: (amount) => plural(amount, 'project', 'projects') },
  { category: 'storage', unit: 'bytes', phrase: (amount) => `${amount} GB storage` },
  { category: 'egress', unit: 'bytes', phrase: (amount) => `${amount} GB transfer` },
  { category: 'apiCompute', unit: 'requests', phrase: (amount) => `${formatCount(amount)} API requests` },
  { category: 'apiCompute', unit: 'megabyteMilliseconds', phrase: (amount) => `${amount} GB-h compute` },
];

/** What a plan includes: its monthly credits, then its platform allowances. */
export function formatPlanIncludes(plan: BillingCatalogPlan): string {
  const parts: string[] = [];
  if (plan.includedMicroCredits > 0) {
    const credits = formatCreditCount(plan.includedMicroCredits);
    parts.push(`${credits} ${credits === '1' ? 'credit' : 'credits'} a month`);
  }
  for (const { category, unit, phrase } of ALLOWANCE_PHRASES) {
    const allowance = plan.allowances.find((entry) => entry.category === category && entry.unit === unit && entry.selector === '*');
    if (allowance !== undefined && allowance.amount > 0) {
      parts.push(phrase(allowance.amount));
    }
  }
  return parts.join(', ');
}

/** `walde billing plans`: one row per plan, the plan in force marked `*`. */
export function formatBillingPlans(catalog: BillingCatalog, current: BillingPlan | null): string {
  const isCurrent = (plan: BillingCatalogPlan): boolean =>
    current !== null && current.productId === plan.productId && current.priceId === plan.priceId;
  const rows = catalog.plans.map((plan) => ({
    label: isCurrent(plan) ? `${plan.name} *` : plan.name,
    price: formatPlanPrice(plan),
    includes: formatPlanIncludes(plan),
  }));
  const labelWidth = Math.max(0, ...rows.map((row) => row.label.length)) + 2;
  const priceWidth = Math.max('Price'.length, ...rows.map((row) => row.price.length)) + 3;
  const lines = [`${''.padEnd(labelWidth)}${'Price'.padEnd(priceWidth)}Includes`];
  for (const row of rows) {
    lines.push(`${row.label.padEnd(labelWidth)}${row.price.padEnd(priceWidth)}${row.includes}`.trimEnd());
  }
  return lines.join('\n');
}

function quoteLineLabel(line: BillingQuoteLine, options: BillingFormatOptions): string {
  if (line.kind === 'credits') {
    return plural(line.quantity, 'credit', 'credits');
  }
  return line.prorated
    ? `${line.name}, ${formatPeriod(line.periodStart, line.periodEnd, options.timeZone)}`
    : `${line.name}, monthly`;
}

/** The hub's tax label: `VAT 23%`, `VAT reverse charge`, or `Tax 0%`. */
export function formatTaxLabel(tax: BillingQuoteTax): string {
  switch (tax.treatment) {
    case 'standard':
      return `${tax.name} ${tax.ratePercent}%`;
    case 'reverse-charge':
      return 'VAT reverse charge';
    default:
      return 'Tax 0%';
  }
}

/** A quote block: the heading, the lines, the tax, the total, and after an upgrade the renewal that follows. */
export function formatBillingQuote(view: BillingQuoteView, options: BillingFormatOptions = {}): string {
  const rows: Array<[string, string]> = [
    ...view.quote.lines.map((line): [string, string] => [quoteLineLabel(line, options), formatEur(line.amountEurcent)]),
    [formatTaxLabel(view.quote.tax), formatEur(view.quote.tax.amountEurcent)],
    [view.totalLabel, formatEur(view.quote.totalEurcent)],
  ];
  const width = Math.max(QUOTE_WIDTH, ...rows.map(([label, amount]) => label.length + QUOTE_GAP + amount.length));
  const lines: string[] = view.title === null ? [] : [view.title];
  for (const [label, amount] of rows) {
    lines.push(`  ${label}${' '.repeat(width - label.length - amount.length)}${amount}`);
  }
  if (view.quote.renewal !== null) {
    lines.push(`Then ${formatEur(view.quote.renewal.totalEurcent)} / month from ${formatShortDate(view.quote.renewal.at, options.timeZone)}.`);
  }
  return lines.join('\n');
}

function invoiceStatusLabel(status: string): string {
  return status === '' ? '' : `${status.charAt(0).toUpperCase()}${status.slice(1)}`;
}

/** `walde billing invoices`: the table, and the command that lists the older ones when there are more. */
export function formatBillingInvoices(page: BillingInvoicesPage, options: BillingFormatOptions = {}): string {
  if (page.invoices.length === 0) {
    return 'No invoices yet.';
  }
  const rows = page.invoices.map((invoice) => [
    formatBillingDate(invoice.issuedAt, options.timeZone),
    invoice.number,
    invoice.description,
    formatEur(invoice.totalEurcent),
    invoiceStatusLabel(invoice.status),
  ]);
  const header = ['Date', 'Number', 'Description', 'Total', 'Status'];
  const minimums = [INVOICE_WIDTHS.date, INVOICE_WIDTHS.number, INVOICE_WIDTHS.description, INVOICE_WIDTHS.total];
  const widths = minimums.map((minimum, column) => Math.max(minimum, ...rows.map((row) => (row[column] ?? '').length + 3)));
  const render = (cells: readonly string[]): string =>
    cells.map((text, column) => (column < widths.length ? text.padEnd(widths[column] ?? 0) : text)).join('').trimEnd();
  const lines = [render(header), ...rows.map(render)];
  if (page.next !== '') {
    lines.push(`Older: walde billing invoices --before ${page.next}`);
  }
  return lines.join('\n');
}

/** The width the labels of `walde billing auto-top-up` are padded to. */
const AUTO_TOP_UP_LABEL_WIDTH = 15;

const FAILURE_SENTENCES: Readonly<Record<string, string>> = {
  'expired-card': 'Your card expired.',
  'insufficient-funds': 'Your card has insufficient funds.',
  declined: 'Your card was declined.',
};

/**
 * `walde billing auto-top-up`: `On`, `Off`, `Off (Your card expired.)`,
 * `Waiting`, or `Paused until 1 Feb 2027` (the pause is a UTC month start),
 * then the threshold, the amount, and the limit; waiting adds the line
 * that points to the hub's Confirm.
 */
export function formatAutoTopUp(read: AutoTopUp, hubUrl: string): string {
  const state = read.state;
  const label = (text: string, value: string): string => `${text.padEnd(AUTO_TOP_UP_LABEL_WIDTH)}${value}`;
  const first = state.status === 'on' ? 'On'
    : state.status === 'off' ? 'Off'
    : state.status === 'failed' ? `Off (${FAILURE_SENTENCES[state.reason] ?? FAILURE_SENTENCES['declined']})`
    : state.status === 'waiting' ? 'Waiting'
    : `Paused until ${formatBillingDate(Date.parse(state.pausedUntil), 'UTC')}`;
  const settings = read.settings;
  const lines = [
    label('Auto top-up', first),
    label('Below', creditsWord(settings.thresholdMicroCredits)),
    label('Buy', `${settings.amountCredits} ${settings.amountCredits === 1 ? 'credit' : 'credits'}`),
    label('Monthly limit', settings.monthlyLimitEurcent === 0 ? 'none' : formatAutoTopUpEur(settings.monthlyLimitEurcent)),
  ];
  if (state.status === 'waiting') {
    lines.push(`Confirm your top-up of ${formatAutoTopUpEur(state.totalEurcent)}: ${hubUrl}`);
  }
  return lines.join('\n');
}

/** `Auto top-up is on: below 1 credit, buy 5, up to 615.00 EUR a month.` */
export function formatAutoTopUpOn(settings: AutoTopUpSettings): string {
  return `Auto top-up is on: below ${creditsWord(settings.thresholdMicroCredits)}, buy ${settings.amountCredits}, up to ${formatAutoTopUpEur(settings.monthlyLimitEurcent)} a month.`;
}

/** The width of `walde billing pay`'s rows: label, gap, and amount. */
const SETTLEMENT_WIDTH = 35;

/** `2nd`, `11th`, `23rd`: an English ordinal. */
function ordinal(day: number): string {
  const tens = day % 100;
  if (tens >= 11 && tens <= 13) return `${day}th`;
  switch (day % 10) {
    case 1: return `${day}st`;
    case 2: return `${day}nd`;
    case 3: return `${day}rd`;
    default: return `${day}th`;
  }
}

const isoMs = (iso: string): number => (iso === '' ? 0 : Date.parse(iso));

/**
 * The line `walde billing status` prints first while something is overdue
 * (spec issues/2026-12-19-stripe-billing, spec-04): the hub strip's text
 * without its action, or `null` when nothing is overdue or the account
 * is closing. Amounts carry `,` grouping and dates are UTC, as the hub's.
 */
export function formatStandingLine(standing: BillingStanding): string | null {
  const total = formatAutoTopUpEur(standing.totalEurcent);
  const date = (iso: string): string => formatBillingDate(isoMs(iso), 'UTC');
  switch (standing.stage) {
    case 'overdue': {
      const renewal = standing.items.find((item) => item.kind === 'renewal');
      return renewal === undefined ? `Your payment of ${total} failed.` : `Your ${renewal.productName} renewal payment failed.`;
    }
    case 'out-of-credits':
      return `${total} is overdue. Pay by ${date(standing.payBy)} to prevent service interruptions.`;
    case 'paused':
      return `Agents are paused. Pay ${total} to resume.`;
    case 'final-notice':
      return `Final notice: pay ${total} by ${date(standing.keepAccountBy)} to keep your account.`;
    case 'closure-queue':
      return `Final notice: pay ${total} to keep your account.`;
    default:
      return null;
  }
}

/** The settlement's tax row: spec-02's labels. */
function settlementTaxLabel(tax: BillingSettlementPreview['tax']): string {
  switch (tax.treatment) {
    case 'standard':
      return `VAT ${tax.ratePercent}%`;
    case 'reverse-charge':
      return 'VAT reverse charge';
    default:
      return 'Tax 0%';
  }
}

/**
 * `walde billing pay`'s block: `Pay and restart <Plan>` with the lead
 * `Renews on the <ordinal> from now on.` for a restart, `Pay now` for usage
 * alone; then the rows, the tax, and `Due today`.
 */
export function formatSettlementPreview(preview: BillingSettlementPreview, options: BillingFormatOptions = {}): string {
  const timeZone = options.timeZone ?? 'UTC';
  const start = isoMs(preview.periodStart);
  const lines: string[] = preview.kind === 'restart'
    ? [`Pay and restart ${preview.productName}`, `Renews on the ${ordinal(dayParts(start, timeZone).day)} from now on.`]
    : ['Pay now'];
  const rows: Array<[string, string]> = [
    ...preview.lines.map((line): [string, string] => [
      line.kind === 'plan'
        ? `${preview.productName}, ${formatShortDate(start, timeZone)} to ${formatShortDate(isoMs(preview.periodEnd), timeZone)}`
        : 'Usage beyond credits',
      formatAutoTopUpEur(line.netEurcent),
    ]),
    [settlementTaxLabel(preview.tax), formatAutoTopUpEur(preview.tax.eurcent)],
    ['Due today', formatAutoTopUpEur(preview.dueEurcent)],
  ];
  const width = Math.max(SETTLEMENT_WIDTH, ...rows.map(([label, amount]) => label.length + QUOTE_GAP + amount.length));
  lines.push('');
  for (const [label, amount] of rows) {
    lines.push(`${label}${' '.repeat(width - label.length - amount.length)}${amount}`);
  }
  lines.push('');
  return lines.join('\n');
}

/**
 * The message `walde billing` prints for a failure: the platform's
 * sentence, except where the user must act in the hub: its address for a
 * missing card, missing details, and a payment the bank must confirm.
 */
export function billingErrorMessage(error: Error, hubUrl: string): string {
  if (error instanceof BillingBankConfirmationError) {
    return `Your bank asks to confirm this payment. Pay in the hub: ${hubUrl}. Nothing was charged.`;
  }
  if (error instanceof WaldeBillingError) {
    switch (error.reason) {
      case 'card-required':
        return `Add a card in the hub first: ${hubUrl}`;
      case 'details-missing':
        return `Add billing details in the hub first: ${hubUrl}`;
      default:
        return error.message;
    }
  }
  return error.message;
}

/** Reads one answer on the terminal; Ctrl+C cancels the command. */
async function readTerminalAnswer(question: string): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await new Promise<string>((resolve, reject) => {
      lines.once('SIGINT', () => reject(new CancellationError('Operation cancelled by user')));
      lines.question(question).then(resolve, reject);
    });
  } finally {
    lines.close();
  }
}

export interface BillingPresenterOptions {
  readonly write?: (text: string) => void;
  readonly writeError?: (text: string) => void;
  readonly stdinIsTerminal?: () => boolean;
  /** Prints the question and answers the line typed. */
  readonly readAnswer?: (question: string) => Promise<string>;
  readonly timeZone?: string;
}

/** Every line of `walde billing` (spec issues/2026-12-19-stripe-billing, spec-02). */
export class BillingPresenterV1 implements IBillingPresenter {
  private readonly write: (text: string) => void;
  private readonly writeError: (text: string) => void;
  private readonly stdinIsTerminal: () => boolean;
  private readonly readAnswer: (question: string) => Promise<string>;
  private readonly format: BillingFormatOptions;

  constructor(options: BillingPresenterOptions = {}) {
    this.write = options.write ?? ((text) => { process.stdout.write(text); });
    this.writeError = options.writeError ?? ((text) => { console.error(CliTheme.error(text)); });
    this.stdinIsTerminal = options.stdinIsTerminal ?? (() => process.stdin.isTTY === true);
    this.readAnswer = options.readAnswer ?? readTerminalAnswer;
    this.format = options.timeZone !== undefined ? { timeZone: options.timeZone } : {};
  }

  presentStatus(status: BillingStatus, credits: BillingCredits, standing: BillingStanding | null = null): void {
    const overdue = standing === null ? null : formatStandingLine(standing);
    if (overdue !== null) {
      this.line(overdue);
    }
    this.line(formatBillingStatus(status, credits, this.format));
  }

  presentSettlementPreview(preview: BillingSettlementPreview): void {
    this.line(formatSettlementPreview(preview, this.format));
  }

  async confirmSettlement(dueEurcent: number): Promise<boolean> {
    return await this.confirm(`Pay ${formatAutoTopUpEur(dueEurcent)}?`, '--yes');
  }

  presentSettled(dueEurcent: number): void {
    this.line(`Paid ${formatAutoTopUpEur(dueEurcent)}.`);
  }

  presentNothingToPay(sentence: string): void {
    this.line(sentence);
  }

  presentJson(payload: unknown): void {
    this.line(JSON.stringify(payload));
  }

  presentPlans(catalog: BillingCatalog, current: BillingPlan | null): void {
    this.line(formatBillingPlans(catalog, current));
  }

  presentQuote(view: BillingQuoteView): void {
    this.line(formatBillingQuote(view, this.format));
  }

  async confirmTerms(termsUrl: string): Promise<boolean> {
    return await this.confirm(`I accept the terms and conditions (${termsUrl}).`, '--accept-terms');
  }

  async confirmPayment(totalEurcent: number, card: BillingPaymentMethod): Promise<boolean> {
    return await this.confirm(`Pay ${formatEur(totalEurcent)} with ${cardName(card)}?`, '--yes');
  }

  async confirmDowngrade(planName: string, at: number): Promise<boolean> {
    return await this.confirm(`Change to ${planName}? Starts on ${formatBillingDate(at, this.format.timeZone)}.`, '--yes');
  }

  async confirmCancel(planName: string, at: number): Promise<boolean> {
    return await this.confirm(`Cancel ${planName}? ${planName} stays until ${formatBillingDate(at, this.format.timeZone)}.`, '--yes');
  }

  presentPlanActive(planName: string): void {
    this.line(`${planName} is active.`);
  }

  presentDowngradeScheduled(planName: string, at: number): void {
    this.line(`${planName} starts on ${formatBillingDate(at, this.format.timeZone)}.`);
  }

  presentCancelScheduled(planName: string, at: number): void {
    this.line(`${planName} ends on ${formatBillingDate(at, this.format.timeZone)}.`);
  }

  presentKept(planName: string, at: number): void {
    this.line(`${planName} renews on ${formatBillingDate(at, this.format.timeZone)}.`);
  }

  presentCreditsAdded(quantity: number): void {
    this.line(`${plural(quantity, 'credit', 'credits')} added.`);
  }

  presentInvoices(page: BillingInvoicesPage): void {
    this.line(formatBillingInvoices(page, this.format));
  }

  presentInvoiceUrl(url: string): void {
    this.line(url);
  }

  presentAutoTopUp(read: AutoTopUp, hubUrl: string): void {
    this.line(formatAutoTopUp(read, hubUrl));
  }

  presentAutoTopUpOn(settings: AutoTopUpSettings): void {
    this.line(formatAutoTopUpOn(settings));
  }

  presentAutoTopUpOff(): void {
    this.line('Auto top-up is off.');
  }

  presentError(error: Error, hubUrl: string): void {
    this.writeError(error instanceof AutoTopUpRefusal || error instanceof SettlementRefusal ? error.message : `Error: ${billingErrorMessage(error, hubUrl)}`);
    const accessHint = accessHintOf(error.message);
    if (accessHint !== null) this.writeError(`  ${accessHint}`);
    process.exitCode = 1;
  }

  /** `<question> (y/N)`: yes only for `y` or `yes`; without a terminal, a `UserError` naming the flag that answers it. */
  private async confirm(question: string, flag: string): Promise<boolean> {
    if (!this.stdinIsTerminal()) {
      throw new UserError(`no terminal to confirm. Pass ${flag}.`);
    }
    const answer = await this.readAnswer(`${question} (y/N) `);
    return /^y(es)?$/i.test(answer.trim());
  }

  private line(text: string): void {
    this.write(`${text}\n`);
  }
}
