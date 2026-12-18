import { err, ok, type WaldeAdmin, type WaldeLedgerAuditDiscrepancy } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { LedgerCommand, pageCommand, type LedgerCommandOptions } from './ledger-command-context';

/** The bounds of a ranged listing: `--from`, `--to` (ISO timestamps), `--limit`, `--cursor`. */
export interface LedgerRangeOptions {
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

interface RangeFuture<T> {
  from(from: string): RangeFuture<T>;
  to(to: string): RangeFuture<T>;
  limit(limit: number): RangeFuture<T>;
  cursor(cursor: string): RangeFuture<T>;
}

function applyRange<F extends RangeFuture<unknown>>(future: F, options: LedgerRangeOptions): F {
  let ranged = future;
  if (options.from !== undefined) {
    ranged = ranged.from(options.from) as F;
  }
  if (options.to !== undefined) {
    ranged = ranged.to(options.to) as F;
  }
  if (options.limit !== undefined) {
    ranged = ranged.limit(options.limit) as F;
  }
  if (options.cursor !== undefined) {
    ranged = ranged.cursor(options.cursor) as F;
  }
  return ranged;
}

function rangeParts(options: LedgerRangeOptions): string[] {
  return [
    ...(options.from === undefined ? [] : ['--from', options.from]),
    ...(options.to === undefined ? [] : ['--to', options.to]),
    ...(options.limit === undefined ? [] : ['--limit', String(options.limit)]),
  ];
}

/** `walde ledger books <name>`: one page of the ledger's books. */
export class CommandLedgerBooks extends LedgerCommand {
  async execute(options: LedgerCommandOptions & { limit?: number; cursor?: string }): Promise<void> {
    await this.run(
      options,
      'read',
      async (ledger) => {
        let list = ledger.books().list();
        if (options.limit !== undefined) {
          list = list.limit(options.limit);
        }
        if (options.cursor !== undefined) {
          list = list.cursor(options.cursor);
        }
        return await list.resolve();
      },
      (page) => this.presenter.presentBooks({
        ledger: options.name,
        books: page.items,
        nextCursor: page.nextCursor,
        command: pageCommand(['books', options.name, ...(options.limit === undefined ? [] : ['--limit', String(options.limit)])]),
      }),
    );
  }
}

/** `walde ledger entries <name> --book <book>`: one page of the book's entries in recording order. */
export class CommandLedgerEntries extends LedgerCommand {
  async execute(options: LedgerCommandOptions & LedgerRangeOptions): Promise<void> {
    const book = this.requireBook('entries', options);
    await this.run(
      options,
      'read',
      async (ledger) => await applyRange(ledger.book({ id: book }).entries().list(), options).resolve(),
      (page) => this.presenter.presentEntries({
        book,
        entries: page.items,
        nextCursor: page.nextCursor,
        command: pageCommand(['entries', options.name, '--book', book, ...rangeParts(options)]),
      }),
    );
  }
}

/** `walde ledger entry <name> --book <book> <id>`: one entry as JSON. */
export class CommandLedgerEntry extends LedgerCommand {
  async execute(options: LedgerCommandOptions & { id: string }): Promise<void> {
    const book = this.requireBook('entry', options);
    await this.run(
      options,
      'read',
      async (ledger) => await ledger.book({ id: book }).entries().get(options.id).resolve(),
      (entry) => {
        if (entry.isNone()) {
          this.presenter.presentFailure(`No entry "${options.id}" in book "${book}" of ledger "${options.name}".`);
          return;
        }
        this.presenter.presentEntry(entry.value);
      },
    );
  }
}

/** `walde ledger balance <name> --book <book> --account <code> [--account <code> ...]`: balances in the order given. */
export class CommandLedgerBalance extends LedgerCommand {
  async execute(options: LedgerCommandOptions & { accounts?: readonly string[] }): Promise<void> {
    const book = this.requireBook('balance', options);
    const accounts = options.accounts ?? [];
    if (accounts.length === 0) {
      throw new UserError('walde ledger balance needs --account <code>, once per account (at most 100).');
    }
    await this.run(
      options,
      'read',
      async (ledger) => {
        const target = ledger.book({ id: book });
        if (accounts.length === 1) {
          const one = await target.balance({ account: accounts[0] }).resolve();
          return one.isErr() ? err(one.unwrapErr()) : ok([one.unwrap()]);
        }
        return await target.balances({ accounts }).resolve();
      },
      (balances) => this.presenter.presentBalances(balances),
    );
  }
}

/** The names of a book's accounts in its chart, for the trial balance's rows; empty when they cannot be read. */
async function accountNames(walde: WaldeAdmin, siteId: string, ledgerName: string, book: string): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const ledgers = await walde.site({ id: siteId }).ledgers().list().resolve();
  const chart = ledgers.isOk() ? ledgers.unwrap().find((ledger) => ledger.name === ledgerName)?.chart : undefined;
  if (chart === undefined) {
    return names;
  }
  const accounts = walde.site({ id: siteId }).chart({ name: chart }).book({ id: book });
  let cursor = '';
  do {
    const page = await accounts.list().limit(100).cursor(cursor).resolve();
    if (page.isErr()) {
      return names;
    }
    for (const account of page.unwrap().items) {
      names.set(account.code, account.name);
    }
    cursor = page.unwrap().nextCursor;
  } while (cursor !== '');
  return names;
}

/** `walde ledger trial-balance <name> --book <book>`: every posted account by type, with the totals per currency. */
export class CommandLedgerTrialBalance extends LedgerCommand {
  async execute(options: LedgerCommandOptions): Promise<void> {
    const book = this.requireBook('trial-balance', options);
    await this.run(
      options,
      'read',
      async (ledger) => await ledger.book({ id: book }).trialBalance().resolve(),
      async (trialBalance, site) => {
        const names = await accountNames(site.walde, site.siteId, options.name, book);
        this.presenter.presentTrialBalance({ trialBalance, names });
      },
    );
  }
}

/** `walde ledger lines <name> --book <book> --account <code>`: one page of an account's lines in recording order. */
export class CommandLedgerLines extends LedgerCommand {
  async execute(options: LedgerCommandOptions & LedgerRangeOptions & { account?: string }): Promise<void> {
    const book = this.requireBook('lines', options);
    const account = options.account;
    if (account === undefined || account === '') {
      throw new UserError('walde ledger lines needs --account <code>.');
    }
    await this.run(
      options,
      'read',
      async (ledger) => await applyRange(ledger.book({ id: book }).lines({ account }), options).resolve(),
      (page) => this.presenter.presentLines({
        book,
        account,
        lines: page.items,
        nextCursor: page.nextCursor,
        command: pageCommand(['lines', options.name, '--book', book, '--account', account, ...rangeParts(options)]),
      }),
    );
  }
}

/**
 * `walde ledger audit <name> --book <book>`: fold every account's lines and
 * compare them with its balance, following the audit's pages (at most 50
 * accounts each) to the end. A discrepancy exits 1.
 */
export class CommandLedgerAudit extends LedgerCommand {
  async execute(options: LedgerCommandOptions): Promise<void> {
    const book = this.requireBook('audit', options);
    await this.run(
      options,
      'read',
      async (ledger) => {
        const audits = ledger.book({ id: book });
        let checked = 0;
        const discrepancies: WaldeLedgerAuditDiscrepancy[] = [];
        let cursor = '';
        do {
          const page = await audits.audit().cursor(cursor).resolve();
          if (page.isErr()) {
            return err(page.unwrapErr());
          }
          checked += page.unwrap().checked;
          discrepancies.push(...page.unwrap().discrepancies);
          cursor = page.unwrap().nextCursor;
        } while (cursor !== '');
        return ok({ checked, discrepancies });
      },
      (audit) => this.presenter.presentAudit({ book, ...audit }),
    );
  }
}
