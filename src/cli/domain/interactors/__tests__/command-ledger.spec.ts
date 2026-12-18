import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MakeWaldeAdmin,
  WaldeForbiddenError,
  WaldeLedgerError,
  err,
  none,
  ok,
  some,
  type CredentialsProvider,
  type S3ClientFactory,
  type WaldeAdmin,
  type WaldeAdminConfigData,
  type WaldeLedgerBalance,
  type WaldeLedgerEntry,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { CommandChartList } from '@/cli/domain/interactors/command-chart-list';
import { CommandLedgerCreate } from '@/cli/domain/interactors/command-ledger-create';
import { CommandLedgerList } from '@/cli/domain/interactors/command-ledger-list';
import { CommandLedgerPost, CommandLedgerReverse, entryFromFile } from '@/cli/domain/interactors/command-ledger-post';
import {
  CommandLedgerAudit,
  CommandLedgerBalance,
  CommandLedgerBooks,
  CommandLedgerEntries,
  CommandLedgerEntry,
  CommandLedgerLines,
  CommandLedgerTrialBalance,
} from '@/cli/domain/interactors/command-ledger-read';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ChartPresenterV1 } from '@/cli/infra/presenters/chart-presenter-v1';
import { LedgerPresenterV1 } from '@/cli/infra/presenters/ledger-presenter-v1';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

/**
 * `walde ledger` prints through the real presenter, so these pin the exact
 * lines of spec-03's CLI surface and failure table.
 */

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

const LEDGERS = [
  { name: 'books', chart: 'italian-gaap', books: 2, terminationProtection: true },
  { name: 'budget', chart: 'italian-gaap', books: 0, terminationProtection: false },
];

function entry(overrides: Partial<WaldeLedgerEntry> = {}): WaldeLedgerEntry {
  return {
    id: 'manual-2026-12-31-01',
    book: 'acme-srl',
    date: '2026-12-31',
    recordedAt: '2026-12-31T10:00:00.000Z',
    description: 'Accrual',
    lines: [
      { line: 1, account: '6100', currency: 'EUR', debit: 150000n, credit: 0n, memo: '' },
      { line: 2, account: '2400', currency: 'EUR', debit: 0n, credit: 150000n, memo: '' },
    ],
    metadata: {},
    postedBy: 'ops@example.com',
    reverses: '',
    reversedBy: '',
    ...overrides,
  };
}

function balance(account: string, overrides: Partial<WaldeLedgerBalance> = {}): WaldeLedgerBalance {
  return { account, currency: 'EUR', type: 'asset', normalBalance: 'debit', debits: 0n, credits: 0n, net: 0n, balance: 0n, updatedAt: '', ...overrides };
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

function lines(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls.map((call) => String(call[0]).replace(ANSI, ''));
}

type Ops = Partial<Record<'post' | 'reverse' | 'get' | 'entries' | 'books' | 'balance' | 'balances' | 'trialBalance' | 'lines' | 'audit', ReturnType<typeof vi.fn>>>;

/** A fake admin whose ledger operations answer what each test sets; ranged futures record their bounds. */
function installAdmin(ops: Ops & { ledgers?: unknown; charts?: unknown; accounts?: unknown }) {
  const calls: { ledger?: string; book?: string } = {};
  const ranged = (fn: ReturnType<typeof vi.fn> | undefined, args: unknown[], state: Record<string, unknown> = {}): Record<string, unknown> => ({
    from: (v: string) => ranged(fn, args, { ...state, from: v }),
    to: (v: string) => ranged(fn, args, { ...state, to: v }),
    limit: (v: number) => ranged(fn, args, { ...state, limit: v }),
    cursor: (v: string) => ranged(fn, args, { ...state, cursor: v }),
    resolve: async () => fn?.(...args, state),
  });
  const resolving = (fn?: ReturnType<typeof vi.fn>) => (...args: unknown[]) => ({ resolve: async () => fn?.(...args) });
  const admin = {
    site: () => ({
      ledgers: () => ({ list: () => ({ resolve: async () => ops.ledgers ?? ok(LEDGERS) }) }),
      charts: () => ({ list: () => ({ resolve: async () => ops.charts }) }),
      chart: () => ({ book: () => ({ list: () => ranged(vi.fn(async () => ops.accounts ?? ok({ items: [], nextCursor: '' })), []) }) }),
      ledger: ({ name }: { name: string }) => {
        calls.ledger = name;
        return {
          books: () => ({ list: () => ranged(ops.books, []) }),
          book: ({ id }: { id: string }) => {
            calls.book = id;
            return {
              entries: () => ({
                post: resolving(ops.post),
                reverse: resolving(ops.reverse),
                get: resolving(ops.get),
                list: () => ranged(ops.entries, []),
              }),
              balance: resolving(ops.balance),
              balances: resolving(ops.balances),
              trialBalance: resolving(ops.trialBalance),
              lines: (input: unknown) => ranged(ops.lines, [input]),
              audit: () => ranged(ops.audit, []),
            };
          },
        };
      },
    }),
  };
  vi.mocked(MakeWaldeAdmin).mockReturnValue(admin as unknown as WaldeAdmin);
  return calls;
}

function deps<P>(presenter: P) {
  return [
    {} as CredentialsProvider,
    presenter,
    { findWorkspace: vi.fn(async () => null) } as unknown as WorkspaceConfigRepo,
    { execute: vi.fn(async () => ({ siteId: 'site-1', source: 'site-id' as const })) } as unknown as ResolveTarget,
    { execute: vi.fn(async () => new Config(SETTINGS)) } as ILoadConfig,
  ] as const;
}

const ledgerDeps = () => deps(new LedgerPresenterV1());
const TARGET = { name: 'books', book: 'acme-srl', siteId: 'site-1' };

describe('walde ledger', () => {
  let log: ReturnType<typeof vi.spyOn>;
  let error: ReturnType<typeof vi.spyOn>;
  let tempDir: string;

  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    process.exitCode = undefined;
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-ledger-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  function writeJson(name: string, value: unknown): string {
    const filePath = path.join(tempDir, name);
    fs.writeFileSync(filePath, JSON.stringify(value));
    return filePath;
  }

  it('ledger create scaffolds the ledger file over its chart', async () => {
    fs.writeFileSync(path.join(tempDir, 'walde.json'), '{}');
    fs.mkdirSync(path.join(tempDir, 'dev/cloud/src/charts'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'dev/cloud/src/charts/italian-gaap.ts'), "import { WaldeChartOfAccounts } from '@walde.ai/sdk';\n\nexport class ItalianGaap extends WaldeChartOfAccounts {}\n");
    await new CommandLedgerCreate(new LedgerPresenterV1()).execute({ name: 'books', chart: 'italian-gaap', targetPath: tempDir });

    expect(lines(log)).toEqual(['Created dev/cloud/src/ledgers/books.ts (ledger "books", chart "italian-gaap").']);
    const source = fs.readFileSync(path.join(tempDir, 'dev/cloud/src/ledgers/books.ts'), 'utf8');
    expect(source).toContain('extends WaldeLedger');
    expect(source).toContain('../charts/italian-gaap');
    await expect(new CommandLedgerCreate(new LedgerPresenterV1()).execute({ name: 'books', targetPath: tempDir }))
      .rejects.toThrow('walde ledger create needs --chart <chart>');
  });

  it('chart list prints the LEDGERS column', async () => {
    installAdmin({ charts: ok([
      { name: 'italian-gaap', terminationProtection: true, ledgers: ['books', 'budget'] },
      { name: 'us-gaap', terminationProtection: true, ledgers: [] },
    ]) });
    await new CommandChartList(...deps(new ChartPresenterV1())).execute({ siteId: 'site-1' });

    expect(lines(log)[0].split('\n').map((line) => line.trim())).toEqual([
      expect.stringMatching(/^NAME\s+LEDGERS\s+PROTECTED$/),
      expect.stringMatching(/^italian-gaap\s+books, budget\s+yes$/),
      expect.stringMatching(/^us-gaap\s+-\s+yes$/),
    ]);
  });

  it('ledger list prints the ledgers with chart, books and protection', async () => {
    installAdmin({});
    await new CommandLedgerList(...ledgerDeps()).execute({ siteId: 'site-1' });

    expect(lines(log)[0].split('\n').map((line) => line.trim().split(/\s+/))).toEqual([
      ['NAME', 'CHART', 'BOOKS', 'PROTECTED'],
      ['books', 'italian-gaap', '2', 'yes'],
      ['budget', 'italian-gaap', '0', 'no'],
    ]);
  });

  it('ledger post sends bigint amounts and prints the totals', async () => {
    const post = vi.fn(async () => ok({ outcome: 'posted', entry: entry() }));
    const calls = installAdmin({ post });
    const file = writeJson('accrual.json', {
      id: 'manual-2026-12-31-01',
      date: '2026-12-31',
      lines: [{ account: '6100', currency: 'EUR', debit: '150000' }, { account: '2400', currency: 'EUR', credit: '150000', debit: '0' }],
      metadata: {},
    });
    await new CommandLedgerPost(...ledgerDeps()).execute({ ...TARGET, filePath: file });

    expect(calls).toEqual({ ledger: 'books', book: 'acme-srl' });
    expect(post).toHaveBeenCalledWith(expect.objectContaining({
      lines: [{ account: '6100', currency: 'EUR', debit: 150000n }, { account: '2400', currency: 'EUR', credit: 150000n, debit: 0n }],
    }));
    expect(lines(log)).toEqual(['Posted entry manual-2026-12-31-01 to book acme-srl (2 lines; EUR debits 150000, credits 150000).']);
  });

  it('ledger post reports a duplicate and exits 0', async () => {
    installAdmin({ post: vi.fn(async () => ok({ outcome: 'duplicate', entry: entry() })) });
    await new CommandLedgerPost(...ledgerDeps()).execute({ ...TARGET, filePath: writeJson('e.json', { id: 'x' }) });

    expect(lines(log)).toEqual(['Entry manual-2026-12-31-01 was already posted; nothing changed.']);
    expect(process.exitCode).toBeUndefined();
  });

  it('ledger post prints a refused entry with its reason', async () => {
    installAdmin({ post: vi.fn(async () => err(new WaldeLedgerError('currency-mismatch', 'line 2, account 4000 is in USD, the line is in EUR.'))) });
    await new CommandLedgerPost(...ledgerDeps()).execute({ ...TARGET, filePath: writeJson('e.json', { id: 'x' }) });

    expect(lines(error)).toEqual(['Entry refused: currency-mismatch: line 2, account 4000 is in USD, the line is in EUR.']);
    expect(process.exitCode).toBe(1);
  });

  it('entryFromFile leaves values that are not amounts for the API to refuse', () => {
    const parsed = entryFromFile({ lines: [{ debit: '01', credit: 5 }, 'x'] }) as unknown as { lines: unknown[] };
    expect(parsed.lines).toEqual([{ debit: '01', credit: 5n }, 'x']);
  });

  it('ledger reverse posts reversal:<id>', async () => {
    const reverse = vi.fn(async () => ok({ outcome: 'posted', entry: entry({ id: 'reversal:manual-2026-12-31-01', reverses: 'manual-2026-12-31-01' }) }));
    installAdmin({ reverse });
    await new CommandLedgerReverse(...ledgerDeps()).execute({ ...TARGET, id: 'manual-2026-12-31-01', date: '2027-01-01', description: 'Reverse accrual' });

    expect(reverse).toHaveBeenCalledWith('manual-2026-12-31-01', { date: '2027-01-01', description: 'Reverse accrual' });
    expect(lines(log)).toEqual(['Posted reversal:manual-2026-12-31-01 to book acme-srl.']);
  });

  it('ledger reverse prints already-reversed as a refused entry', async () => {
    installAdmin({ reverse: vi.fn(async () => err(new WaldeLedgerError('already-reversed', 'entry "x" in book "acme-srl" was already reversed with other values.'))) });
    await new CommandLedgerReverse(...ledgerDeps()).execute({ ...TARGET, id: 'x', date: '2027-01-02' });

    expect(lines(error)).toEqual(['Entry refused: already-reversed: entry "x" in book "acme-srl" was already reversed with other values.']);
  });

  it('ledger trial-balance prints rows by type with account names and the totals', async () => {
    installAdmin({
      accounts: ok({ items: [{ code: '1200', name: 'Trade receivables' }, { code: '4000', name: 'Services revenue' }], nextCursor: '' }),
      trialBalance: vi.fn(async () => ok({
        groups: [
          { type: 'asset', rows: [balance('1200', { debits: 1840500n, net: 1840500n, balance: 1840500n })], totals: {} },
          { type: 'liability', rows: [], totals: {} },
          { type: 'income', rows: [balance('4000', { type: 'income', normalBalance: 'credit', credits: 1840500n, net: -1840500n, balance: 1840500n })], totals: {} },
        ],
        totals: { EUR: { debits: 1840500n, credits: 1840500n } },
        consistency: 'snapshot',
      })),
    });
    await new CommandLedgerTrialBalance(...ledgerDeps()).execute(TARGET);

    expect(lines(log)).toEqual([
      'ASSET',
      '  1200  Trade receivables  EUR  debit   1840500',
      'INCOME',
      '  4000  Services revenue   EUR  credit  1840500',
      'TOTAL  EUR  debits 1840500  credits 1840500  (snapshot)',
    ]);
  });

  it('ledger balance reads one account or several', async () => {
    const one = vi.fn(async () => ok(balance('1200', { debits: 5n, net: 5n, balance: 5n })));
    const many = vi.fn(async () => ok([balance('1200'), balance('1500')]));
    installAdmin({ balance: one, balances: many });
    await new CommandLedgerBalance(...ledgerDeps()).execute({ ...TARGET, accounts: ['1200'] });
    await new CommandLedgerBalance(...ledgerDeps()).execute({ ...TARGET, accounts: ['1200', '1500'] });

    expect(one).toHaveBeenCalledWith({ account: '1200' });
    expect(many).toHaveBeenCalledWith({ accounts: ['1200', '1500'] });
    const [first, second] = lines(log);
    expect(first.split('\n').map((line) => line.trim().split(/\s+/))).toEqual([
      ['ACCOUNT', 'CURRENCY', 'NORMAL', 'DEBITS', 'CREDITS', 'BALANCE'],
      ['1200', 'EUR', 'debit', '5', '0', '5'],
    ]);
    expect(second.split('\n')).toHaveLength(3);
    await expect(new CommandLedgerBalance(...ledgerDeps()).execute(TARGET)).rejects.toThrow(UserError);
  });

  it('an unknown account prints the chart message', async () => {
    installAdmin({ balance: vi.fn(async () => err(new WaldeLedgerError('unknown-account', 'No account "9999" in book "acme-srl" of chart "italian-gaap".'))) });
    await new CommandLedgerBalance(...ledgerDeps()).execute({ ...TARGET, accounts: ['9999'] });

    expect(lines(error)).toEqual(['No account "9999" in book "acme-srl" of chart "italian-gaap".']);
    expect(process.exitCode).toBe(1);
  });

  it('an unknown ledger lists the ledgers of the site', async () => {
    installAdmin({ trialBalance: vi.fn(async () => err(new WaldeLedgerError('not-found', 'No ledger "us-books".'))) });
    await new CommandLedgerTrialBalance(...ledgerDeps()).execute({ ...TARGET, name: 'us-books' });

    expect(lines(error)).toEqual(['No ledger "us-books" on this site. Ledgers: books, budget.']);
    expect(process.exitCode).toBe(1);
  });

  it('an unknown book names the book and the ledger', async () => {
    installAdmin({ entries: vi.fn(async () => err(new WaldeLedgerError('book-not-found', 'No book.'))) });
    await new CommandLedgerEntries(...ledgerDeps()).execute({ ...TARGET, book: 'globex' });

    expect(lines(error)).toEqual(['No book "globex" in ledger "books".']);
    expect(process.exitCode).toBe(1);
  });

  it('ledger entries prints a page and the command of the next one', async () => {
    const entries = vi.fn(async () => ok({ items: [entry(), entry({ id: 'reversal:x', reverses: 'x', description: '' })], nextCursor: 'c2' }));
    installAdmin({ entries });
    await new CommandLedgerEntries(...ledgerDeps()).execute({ ...TARGET, from: '2026-12-01T00:00:00.000Z', limit: 2 });

    expect(entries).toHaveBeenCalledWith({ from: '2026-12-01T00:00:00.000Z', limit: 2 });
    const output = lines(log);
    const rows = output[0].split('\n').map((line) => line.trim());
    expect(rows[0].split(/\s+/)).toEqual(['ID', 'DATE', 'RECORDED', 'DESCRIPTION', 'LINES', 'REVERSAL']);
    expect(rows[1]).toMatch(/^manual-2026-12-31-01\s+2026-12-31\s+2026-12-31T10:00:00.000Z\s+Accrual\s+2\s+-$/);
    expect(rows[2]).toMatch(/^reversal:x\s+.*\s+-\s+2\s+reverses x$/);
    expect(output[2]).toBe('More entries: walde ledger entries books --book acme-srl --from 2026-12-01T00:00:00.000Z --limit 2 --cursor c2');
  });

  it('ledger entry prints the entry as JSON with string amounts, and names a missing one', async () => {
    installAdmin({ get: vi.fn(async (id: string) => ok(id === 'missing' ? none() : some(entry()))) });
    await new CommandLedgerEntry(...ledgerDeps()).execute({ ...TARGET, id: 'manual-2026-12-31-01' });
    await new CommandLedgerEntry(...ledgerDeps()).execute({ ...TARGET, id: 'missing' });

    expect(JSON.parse(lines(log)[0]).lines[0]).toEqual({ line: 1, account: '6100', currency: 'EUR', debit: '150000', credit: '0', memo: '' });
    expect(lines(error)).toEqual(['No entry "missing" in book "acme-srl" of ledger "books".']);
    expect(process.exitCode).toBe(1);
  });

  it('ledger books and lines pass their bounds', async () => {
    const books = vi.fn(async () => ok({ items: [{ id: 'acme-srl', firstPostedAt: '2026-12-17T10:00:00.000Z' }], nextCursor: '' }));
    const lineList = vi.fn(async () => ok({ items: [{ entryId: 'e1', line: 1, date: '2026-12-17', recordedAt: '2026-12-17T10:00:00.000Z', description: '', currency: 'EUR', debit: 7n, credit: 0n, memo: '' }], nextCursor: '' }));
    installAdmin({ books, lines: lineList });
    await new CommandLedgerBooks(...ledgerDeps()).execute({ name: 'books', siteId: 'site-1', limit: 10 });
    await new CommandLedgerLines(...ledgerDeps()).execute({ ...TARGET, account: '1200', to: '2026-12-31T23:59:59.999Z' });

    expect(books).toHaveBeenCalledWith({ limit: 10 });
    expect(lineList).toHaveBeenCalledWith({ account: '1200' }, { to: '2026-12-31T23:59:59.999Z' });
    const [booksTable, linesTable] = lines(log);
    expect(booksTable.split('\n')[1].trim().split(/\s+/)).toEqual(['acme-srl', '2026-12-17T10:00:00.000Z']);
    expect(linesTable.split('\n')[1].trim().split(/\s+/)).toEqual(['2026-12-17T10:00:00.000Z', 'e1', '1', '2026-12-17', 'EUR', '7', '0', '-']);
    await expect(new CommandLedgerLines(...ledgerDeps()).execute(TARGET)).rejects.toThrow('walde ledger lines needs --account <code>.');
  });

  it('ledger audit follows every page and reports no discrepancies', async () => {
    const audit = vi.fn(async (state: { cursor?: string }) => ok(state.cursor === ''
      ? { checked: 50, discrepancies: [], nextCursor: 'p2' }
      : { checked: 98, discrepancies: [], nextCursor: '' }));
    installAdmin({ audit });
    await new CommandLedgerAudit(...ledgerDeps()).execute(TARGET);

    expect(audit.mock.calls.map((call) => call[0])).toEqual([{ cursor: '' }, { cursor: 'p2' }]);
    expect(lines(log)).toEqual(['Checked 148 accounts of book acme-srl: no discrepancies.']);
    expect(process.exitCode).toBeUndefined();
  });

  it('ledger audit prints one line per discrepancy and exits 1', async () => {
    installAdmin({ audit: vi.fn(async () => ok({
      checked: 3,
      discrepancies: [
        { account: '1200', stored: { debits: 10n, credits: 0n }, folded: { debits: 9n, credits: 0n } },
        { account: '4000', stored: { debits: 0n, credits: 10n }, folded: { debits: 0n, credits: 9n } },
      ],
      nextCursor: '',
    })) });
    await new CommandLedgerAudit(...ledgerDeps()).execute(TARGET);

    expect(lines(error)).toEqual([
      '1200  stored debits 10 credits 0  lines debits 9 credits 0',
      '4000  stored debits 0 credits 10  lines debits 0 credits 9',
      '2 discrepancies in book acme-srl.',
    ]);
    expect(process.exitCode).toBe(1);
  });

  it('every book command needs --book', async () => {
    await expect(new CommandLedgerTrialBalance(...ledgerDeps()).execute({ name: 'books' }))
      .rejects.toThrow('walde ledger trial-balance needs --book <book>.');
  });

  it('a missing permission prints the existing message', async () => {
    installAdmin({ post: vi.fn(async () => err(new WaldeForbiddenError('Forbidden: dev.ledger.post'))) });
    await new CommandLedgerPost(...ledgerDeps()).execute({ ...TARGET, filePath: writeJson('e.json', { id: 'x' }) });

    expect(lines(error)).toEqual(['✗ Error: Forbidden: dev.ledger.post']);
    expect(process.exitCode).toBe(1);
  });
});
