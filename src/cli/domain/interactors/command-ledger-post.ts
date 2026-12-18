import type { WaldeLedgerEntry, WaldeLedgerEntryInput } from '@walde.ai/sdk';

import { readJsonObjectFile } from './account-command-context';
import { LedgerCommand, type LedgerCommandOptions } from './ledger-command-context';

/** A wire amount: a decimal string of at most 30 digits without leading zeros. */
const WIRE_AMOUNT = /^(0|[1-9][0-9]{0,29})$/;

/**
 * The entry of `--file`, which holds the HTTP `entry` object: each line's
 * `debit` and `credit` decimal strings (or safe integers) become `bigint`.
 * Any other value is left as it is, for the API to refuse it with the
 * field's name.
 */
export function entryFromFile(raw: Record<string, unknown>): WaldeLedgerEntryInput {
  if (!Array.isArray(raw.lines)) {
    return raw as unknown as WaldeLedgerEntryInput;
  }
  const lines = raw.lines.map((line: unknown) => {
    if (typeof line !== 'object' || line === null || Array.isArray(line)) {
      return line;
    }
    const parsed: Record<string, unknown> = { ...(line as Record<string, unknown>) };
    for (const side of ['debit', 'credit'] as const) {
      const value = parsed[side];
      if (typeof value === 'string' && WIRE_AMOUNT.test(value)) {
        parsed[side] = BigInt(value);
      } else if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
        parsed[side] = BigInt(value);
      }
    }
    return parsed;
  });
  return { ...raw, lines } as unknown as WaldeLedgerEntryInput;
}

/** `EUR debits 150000, credits 150000`, per currency in order of first appearance. */
export function describeTotals(entry: WaldeLedgerEntry): string {
  const totals = new Map<string, { debits: bigint; credits: bigint }>();
  for (const line of entry.lines) {
    const total = totals.get(line.currency) ?? { debits: 0n, credits: 0n };
    totals.set(line.currency, { debits: total.debits + line.debit, credits: total.credits + line.credit });
  }
  return [...totals.entries()].map(([currency, total]) => `${currency} debits ${total.debits.toString()}, credits ${total.credits.toString()}`).join('; ');
}

/**
 * `walde ledger post <name> --book <book> --file entry.json`: posts the
 * entry the file holds. A repeat of an entry already posted with the same
 * values changes nothing and exits 0.
 */
export class CommandLedgerPost extends LedgerCommand {
  async execute(options: LedgerCommandOptions & { filePath: string }): Promise<void> {
    const book = this.requireBook('post', options);
    const entry = entryFromFile(readJsonObjectFile(options.filePath, 'entry'));
    await this.run(
      options,
      'write',
      async (ledger) => await ledger.book({ id: book }).entries().post(entry).resolve(),
      ({ outcome, entry: posted }) => this.presenter.presentDone(
        outcome === 'duplicate'
          ? `Entry ${posted.id} was already posted; nothing changed.`
          : `Posted entry ${posted.id} to book ${book} (${posted.lines.length} lines; ${describeTotals(posted)}).`,
      ),
    );
  }
}

/**
 * `walde ledger reverse <name> --book <book> <id> --date <date>`: posts the
 * reversal `reversal:<id>`. A repeat with the same date and description
 * changes nothing and exits 0.
 */
export class CommandLedgerReverse extends LedgerCommand {
  async execute(options: LedgerCommandOptions & { id: string; date?: string; description?: string }): Promise<void> {
    const book = this.requireBook('reverse', options);
    const input = { date: options.date ?? '', ...(options.description === undefined ? {} : { description: options.description }) };
    await this.run(
      options,
      'write',
      async (ledger) => await ledger.book({ id: book }).entries().reverse(options.id, input).resolve(),
      ({ outcome, entry }) => this.presenter.presentDone(
        outcome === 'duplicate'
          ? `Entry ${entry.id} was already posted; nothing changed.`
          : `Posted ${entry.id} to book ${book}.`,
      ),
    );
  }
}
