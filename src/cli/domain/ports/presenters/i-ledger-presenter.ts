import type {
  WaldeLedgerAuditDiscrepancy,
  WaldeLedgerBalance,
  WaldeLedgerBook,
  WaldeLedgerEntry,
  WaldeLedgerLineRecord,
  WaldeLedgerSummary,
  WaldeTrialBalance,
} from '@walde.ai/sdk';

/** The command line that prints the next page of a listing. */
export interface LedgerNextPage {
  readonly nextCursor: string;
  /** The command without `--cursor`, e.g. `walde ledger entries books --book acme-srl`. */
  readonly command: string;
}

/**
 * What `walde ledger` prints. Every `present...NotFound`, `...Refused` or
 * `...Failure` method writes to standard error and sets exit code 1.
 * Amounts print in minor units, as decimal strings.
 */
export interface ILedgerPresenter {
  presentLedgerCreated(input: { name: string; chart: string; relativePath: string }): void;
  presentLedgers(ledgers: readonly WaldeLedgerSummary[]): void;
  presentBooks(input: { ledger: string; books: readonly WaldeLedgerBook[] } & LedgerNextPage): void;
  presentEntries(input: { book: string; entries: readonly WaldeLedgerEntry[] } & LedgerNextPage): void;
  presentEntry(entry: WaldeLedgerEntry): void;
  presentBalances(balances: readonly WaldeLedgerBalance[]): void;
  /** The trial balance by type, each row with its account's name (`''` when unknown). */
  presentTrialBalance(input: { trialBalance: WaldeTrialBalance; names: ReadonlyMap<string, string> }): void;
  presentLines(input: { book: string; account: string; lines: readonly WaldeLedgerLineRecord[] } & LedgerNextPage): void;
  presentAudit(input: { book: string; checked: number; discrepancies: readonly WaldeLedgerAuditDiscrepancy[] }): void;
  /** A line of success, printed as given. */
  presentDone(message: string): void;
  presentLedgerNotFound(input: { ledger: string; ledgers: readonly string[] }): void;
  presentBookNotFound(input: { ledger: string; book: string }): void;
  presentEntryRefused(input: { reason: string; message: string }): void;
  presentError(message: string): void;
  /** A failure printed as given, without the `✗ Error:` prefix. */
  presentFailure(message: string): void;
}
