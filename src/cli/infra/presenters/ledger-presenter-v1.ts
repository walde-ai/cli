import type {
  WaldeLedgerAuditDiscrepancy,
  WaldeLedgerBalance,
  WaldeLedgerBook,
  WaldeLedgerEntry,
  WaldeLedgerLineRecord,
  WaldeLedgerSummary,
  WaldeTrialBalance,
} from '@walde.ai/sdk';

import type { ILedgerPresenter, LedgerNextPage } from '@/cli/domain/ports/presenters/i-ledger-presenter';
import { borderlessTable } from './chart-presenter-v1';
import { CliTheme } from './cli-theme';

/** Pad every column of rows of text to its widest cell, two spaces apart. */
function alignColumns(rows: readonly (readonly string[])[], indent = ''): string[] {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, index) => {
      widths[index] = Math.max(widths[index] ?? 0, cell.length);
    });
  }
  return rows.map((row) => indent + row.map((cell, index) => (index === row.length - 1 ? cell : cell.padEnd(widths[index]))).join('  '));
}

/** An entry as JSON: amounts as decimal strings. */
export function entryJson(entry: WaldeLedgerEntry): string {
  return JSON.stringify(entry, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value), 2);
}

/** The output of `walde ledger`, in the style of the store and chart commands. */
export class LedgerPresenterV1 implements ILedgerPresenter {
  public presentLedgerCreated(input: { name: string; chart: string; relativePath: string }): void {
    console.log(CliTheme.accent(`Created ${input.relativePath} (ledger "${input.name}", chart "${input.chart}").`));
  }

  public presentLedgers(ledgers: readonly WaldeLedgerSummary[]): void {
    if (ledgers.length === 0) {
      console.log(CliTheme.soft('No ledgers on this site.'));
      return;
    }
    const table = borderlessTable(['NAME', 'CHART', 'BOOKS', 'PROTECTED']);
    for (const ledger of ledgers) {
      table.push([ledger.name, ledger.chart, String(ledger.books), ledger.terminationProtection ? 'yes' : 'no'].map((cell): string => CliTheme.body(cell)));
    }
    console.log(table.toString());
  }

  public presentBooks(input: { ledger: string; books: readonly WaldeLedgerBook[] } & LedgerNextPage): void {
    if (input.books.length === 0 && input.nextCursor === '') {
      console.log(CliTheme.soft(`No books in ledger ${input.ledger}: a book appears with its first post.`));
      return;
    }
    const table = borderlessTable(['BOOK', 'FIRST POSTED']);
    for (const book of input.books) {
      table.push([CliTheme.body(book.id), CliTheme.body(book.firstPostedAt)]);
    }
    console.log(table.toString());
    this.presentNextPage('books', input);
  }

  public presentEntries(input: { book: string; entries: readonly WaldeLedgerEntry[] } & LedgerNextPage): void {
    if (input.entries.length === 0 && input.nextCursor === '') {
      console.log(CliTheme.soft(`No entries in book ${input.book} in this range.`));
      return;
    }
    const table = borderlessTable(['ID', 'DATE', 'RECORDED', 'DESCRIPTION', 'LINES', 'REVERSAL']);
    for (const entry of input.entries) {
      const reversal = entry.reverses !== '' ? `reverses ${entry.reverses}` : entry.reversedBy !== '' ? `reversed by ${entry.reversedBy}` : '-';
      table.push([entry.id, entry.date, entry.recordedAt, entry.description === '' ? '-' : entry.description, String(entry.lines.length), reversal]
        .map((cell): string => CliTheme.body(cell)));
    }
    console.log(table.toString());
    this.presentNextPage('entries', input);
  }

  public presentEntry(entry: WaldeLedgerEntry): void {
    console.log(entryJson(entry));
  }

  public presentBalances(balances: readonly WaldeLedgerBalance[]): void {
    const table = borderlessTable(['ACCOUNT', 'CURRENCY', 'NORMAL', 'DEBITS', 'CREDITS', 'BALANCE']);
    for (const balance of balances) {
      table.push([
        balance.account,
        balance.currency,
        balance.normalBalance,
        balance.debits.toString(),
        balance.credits.toString(),
        balance.balance.toString(),
      ].map((cell): string => CliTheme.body(cell)));
    }
    console.log(table.toString());
  }

  public presentTrialBalance(input: { trialBalance: WaldeTrialBalance; names: ReadonlyMap<string, string> }): void {
    const { trialBalance, names } = input;
    const rows: string[][] = [];
    const groupStarts = new Map<number, string>();
    for (const group of trialBalance.groups) {
      if (group.rows.length === 0) {
        continue;
      }
      groupStarts.set(rows.length, group.type.toUpperCase());
      for (const row of group.rows) {
        rows.push([row.account, names.get(row.account) ?? '', row.currency, row.normalBalance, row.balance.toString()]);
      }
    }
    const aligned = alignColumns(rows, '  ');
    if (rows.length === 0) {
      console.log(CliTheme.soft('No posted accounts.'));
    }
    aligned.forEach((line, index) => {
      const header = groupStarts.get(index);
      if (header !== undefined) {
        console.log(CliTheme.accent(header));
      }
      console.log(CliTheme.body(line));
    });
    for (const [currency, total] of Object.entries(trialBalance.totals)) {
      console.log(CliTheme.accent(`TOTAL  ${currency}  debits ${total.debits.toString()}  credits ${total.credits.toString()}  (${trialBalance.consistency})`));
    }
  }

  public presentLines(input: { book: string; account: string; lines: readonly WaldeLedgerLineRecord[] } & LedgerNextPage): void {
    if (input.lines.length === 0 && input.nextCursor === '') {
      console.log(CliTheme.soft(`No lines of account ${input.account} in book ${input.book} in this range.`));
      return;
    }
    const table = borderlessTable(['RECORDED', 'ENTRY', 'LINE', 'DATE', 'CURRENCY', 'DEBIT', 'CREDIT', 'MEMO']);
    for (const line of input.lines) {
      table.push([
        line.recordedAt,
        line.entryId,
        String(line.line),
        line.date,
        line.currency,
        line.debit.toString(),
        line.credit.toString(),
        line.memo === '' ? '-' : line.memo,
      ].map((cell): string => CliTheme.body(cell)));
    }
    console.log(table.toString());
    this.presentNextPage('lines', input);
  }

  public presentAudit(input: { book: string; checked: number; discrepancies: readonly WaldeLedgerAuditDiscrepancy[] }): void {
    if (input.discrepancies.length === 0) {
      console.log(CliTheme.accent(`Checked ${input.checked} accounts of book ${input.book}: no discrepancies.`));
      return;
    }
    const rows = input.discrepancies.map((entry) => [
      entry.account,
      `stored debits ${entry.stored.debits.toString()} credits ${entry.stored.credits.toString()}`,
      `lines debits ${entry.folded.debits.toString()} credits ${entry.folded.credits.toString()}`,
    ]);
    for (const line of alignColumns(rows)) {
      console.error(CliTheme.error(line));
    }
    const count = input.discrepancies.length;
    this.fail(`${count} ${count === 1 ? 'discrepancy' : 'discrepancies'} in book ${input.book}.`);
  }

  public presentDone(message: string): void {
    console.log(CliTheme.accent(message));
  }

  public presentLedgerNotFound(input: { ledger: string; ledgers: readonly string[] }): void {
    const known = input.ledgers.length === 0 ? 'none' : input.ledgers.join(', ');
    this.fail(`No ledger "${input.ledger}" on this site. Ledgers: ${known}.`);
  }

  public presentBookNotFound(input: { ledger: string; book: string }): void {
    this.fail(`No book "${input.book}" in ledger "${input.ledger}".`);
  }

  public presentEntryRefused(input: { reason: string; message: string }): void {
    this.fail(`Entry refused: ${input.reason}: ${input.message}`);
  }

  public presentError(message: string): void {
    this.fail(`✗ Error: ${message}`);
  }

  public presentFailure(message: string): void {
    this.fail(message);
  }

  private presentNextPage(what: string, page: LedgerNextPage): void {
    if (page.nextCursor !== '') {
      console.log('');
      console.log(CliTheme.soft(`More ${what}: ${page.command} --cursor ${page.nextCursor}`));
    }
  }

  private fail(message: string): void {
    console.error(CliTheme.error(message));
    process.exitCode = 1;
  }
}
