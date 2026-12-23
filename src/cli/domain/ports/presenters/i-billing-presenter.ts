import type {
  AutoTopUp,
  AutoTopUpSettings,
  BillingCatalog,
  BillingInvoicesPage,
  BillingPaymentMethod,
  BillingPlan,
  BillingQuote,
  BillingSettlementPreview,
  BillingStanding,
  BillingStatus,
} from '@walde.ai/sdk';

/** The credits line of `walde billing status`, from `admin.usage().summary()` and the plan. */
export interface BillingCredits {
  /** The plan's remaining credits plus the purchased ones. */
  readonly availableMicroCredits: number;
  /** What remains of the period's plan credits. */
  readonly planMicroCredits: number;
  /** What the plan includes each period; zero without a plan. */
  readonly planIncludedMicroCredits: number;
  readonly purchasedMicroCredits: number;
}

/** A quote block: the optional heading, the quote's lines with the hub's labels, the tax, and the total. */
export interface BillingQuoteView {
  /** `Pro` for a first subscription, `Upgrade to Pro` for an upgrade, `null` for credits. */
  readonly title: string | null;
  readonly quote: BillingQuote;
  /** `Due today` for a plan, `Total` for credits. */
  readonly totalLabel: string;
}

/** Output and prompts of `walde billing`. */
export interface IBillingPresenter {
  /** The status; while something is overdue, the strip's line first (spec-04). */
  presentStatus(status: BillingStatus, credits: BillingCredits, standing?: BillingStanding | null): void;
  /** `walde billing pay`'s block: the title, the lead of a restart, the rows, the tax, and `Due today` (spec-04). */
  presentSettlementPreview(preview: BillingSettlementPreview): void;
  /** `Pay <due>? (y/N)`; refuses without a terminal, naming `--yes`. */
  confirmSettlement(dueEurcent: number): Promise<boolean>;
  /** `Paid <due>.` */
  presentSettled(dueEurcent: number): void;
  /** The API's sentence for a tenant with nothing to pay. */
  presentNothingToPay(sentence: string): void;
  /** `--json`: the SDK's answer on one line. */
  presentJson(payload: unknown): void;
  /** The plan table; `current` is marked `*`. */
  presentPlans(catalog: BillingCatalog, current: BillingPlan | null): void;
  presentQuote(view: BillingQuoteView): void;
  /** `I accept the terms and conditions (<url>). (y/N)`; refuses without a terminal, naming `--accept-terms`. */
  confirmTerms(termsUrl: string): Promise<boolean>;
  /** `Pay <total> with <card>? (y/N)`; refuses without a terminal, naming `--yes`. */
  confirmPayment(totalEurcent: number, card: BillingPaymentMethod): Promise<boolean>;
  /** `Change to <plan>? Starts on <date>. (y/N)`. */
  confirmDowngrade(planName: string, at: number): Promise<boolean>;
  /** `Cancel <plan>? <plan> stays until <date>. (y/N)`. */
  confirmCancel(planName: string, at: number): Promise<boolean>;
  /** `<plan> is active.` */
  presentPlanActive(planName: string): void;
  /** `<plan> starts on <date>.` */
  presentDowngradeScheduled(planName: string, at: number): void;
  /** `<plan> ends on <date>.` */
  presentCancelScheduled(planName: string, at: number): void;
  /** `<plan> renews on <date>.` */
  presentKept(planName: string, at: number): void;
  /** `<n> credits added.` */
  presentCreditsAdded(quantity: number): void;
  presentInvoices(page: BillingInvoicesPage): void;
  presentInvoiceUrl(url: string): void;
  /** `walde billing auto-top-up`: the state line, the settings, and the confirmation line while waiting. */
  presentAutoTopUp(read: AutoTopUp, hubUrl: string): void;
  /** `Auto top-up is on: below 1 credit, buy 5, up to 615.00 EUR a month.` */
  presentAutoTopUpOn(settings: AutoTopUpSettings): void;
  /** `Auto top-up is off.` */
  presentAutoTopUpOff(): void;
  /** `Error: <message>`, with the hub address where the user must act there; the command exits 1. */
  presentError(error: Error, hubUrl: string): void;
}
