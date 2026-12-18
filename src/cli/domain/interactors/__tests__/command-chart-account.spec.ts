import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MakeWaldeAdmin,
  WaldeChartError,
  WaldeForbiddenError,
  err,
  none,
  ok,
  some,
  type CredentialsProvider,
  type S3ClientFactory,
  type WaldeAccount,
  type WaldeAdmin,
  type WaldeAdminConfigData,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { CommandAccountCreate } from '@/cli/domain/interactors/command-account-create';
import { CommandAccountGet } from '@/cli/domain/interactors/command-account-get';
import { CommandAccountList } from '@/cli/domain/interactors/command-account-list';
import { CommandAccountPatchProperties, CommandAccountSetProperties } from '@/cli/domain/interactors/command-account-properties';
import { CommandAccountRename } from '@/cli/domain/interactors/command-account-rename';
import { CommandAccountDeactivate, CommandAccountReactivate } from '@/cli/domain/interactors/command-account-status';
import { CommandChartCreate } from '@/cli/domain/interactors/command-chart-create';
import { CommandChartList } from '@/cli/domain/interactors/command-chart-list';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ChartPresenterV1 } from '@/cli/infra/presenters/chart-presenter-v1';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

/**
 * `walde chart` and `walde account` print through the real presenter, so
 * these pin the exact lines of spec-02's CLI surface and failure table.
 */

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

function account(overrides: Partial<WaldeAccount> = {}): WaldeAccount {
  return {
    book: 'acme-srl',
    code: '6100',
    name: 'Rent',
    type: 'expense',
    normalBalance: 'debit',
    currency: 'EUR',
    status: 'active',
    properties: {},
    createdAt: '2026-12-19T10:58:12.410Z',
    updatedAt: '2026-12-19T10:58:12.410Z',
    ...overrides,
  };
}

const CHARTS = [
  { name: 'italian-gaap', terminationProtection: true },
  { name: 'us-gaap', terminationProtection: false },
];

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

function lines(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls.map((call) => String(call[0]).replace(ANSI, ''));
}

type AccountOps = Record<string, ReturnType<typeof vi.fn>>;

/** A fake admin whose book and account operations answer what each test sets. */
function installAdmin(ops: { book?: AccountOps; account?: AccountOps; properties?: AccountOps; charts?: unknown }) {
  const calls: { book?: string; chart?: string; code?: string } = {};
  const resolving = (fn?: ReturnType<typeof vi.fn>) => (...args: unknown[]) => ({ resolve: async () => fn?.(...args) });
  const admin = {
    site: () => ({
      charts: () => ({ list: () => ({ resolve: async () => ops.charts ?? ok(CHARTS) }) }),
      chart: ({ name }: { name: string }) => {
        calls.chart = name;
        return {
          book: ({ id }: { id: string }) => {
            calls.book = id;
            const list = (state: { limit?: number; cursor?: string }) => ({
              limit: (n: number) => list({ ...state, limit: n }),
              cursor: (c: string) => list({ ...state, cursor: c }),
              resolve: async () => ops.book?.list?.(state),
            });
            return {
              list: () => list({}),
              create: resolving(ops.book?.create),
              account: (code: string) => {
                calls.code = code;
                return {
                  get: resolving(ops.account?.get),
                  rename: resolving(ops.account?.rename),
                  deactivate: resolving(ops.account?.deactivate),
                  reactivate: resolving(ops.account?.reactivate),
                  properties: () => ({ set: resolving(ops.properties?.set), patch: resolving(ops.properties?.patch) }),
                };
              },
            };
          },
        };
      },
    }),
  };
  vi.mocked(MakeWaldeAdmin).mockReturnValue(admin as unknown as WaldeAdmin);
  return calls;
}

function deps() {
  return [
    {} as CredentialsProvider,
    new ChartPresenterV1(),
    { findWorkspace: vi.fn(async () => null) } as unknown as WorkspaceConfigRepo,
    { execute: vi.fn(async () => ({ siteId: 'site-1', source: 'site-id' as const })) } as unknown as ResolveTarget,
    { execute: vi.fn(async () => new Config(SETTINGS)) } as ILoadConfig,
  ] as const;
}

const TARGET = { chart: 'italian-gaap', book: 'acme-srl', siteId: 'site-1' };

describe('walde chart and walde account', () => {
  let log: ReturnType<typeof vi.spyOn>;
  let error: ReturnType<typeof vi.spyOn>;
  let tempDir: string;

  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    process.exitCode = undefined;
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-chart-'));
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

  it('chart create scaffolds the chart file and names it', async () => {
    fs.writeFileSync(path.join(tempDir, 'walde.json'), '{}');
    await new CommandChartCreate(new ChartPresenterV1()).execute({ name: 'italian-gaap', targetPath: tempDir });

    expect(lines(log)).toEqual(['Created dev/cloud/src/charts/italian-gaap.ts (chart "italian-gaap").']);
    expect(fs.readFileSync(path.join(tempDir, 'dev/cloud/src/charts/italian-gaap.ts'), 'utf8'))
      .toContain('export class ItalianGaap extends WaldeChartOfAccounts {}');
    await expect(new CommandChartCreate(new ChartPresenterV1()).execute({ name: 'italian-gaap', targetPath: tempDir }))
      .rejects.toThrow(UserError);
  });

  it('chart list prints NAME, LEDGERS and PROTECTED', async () => {
    installAdmin({});
    await new CommandChartList(...deps()).execute({ siteId: 'site-1' });

    const [table] = lines(log);
    expect(table.split('\n').map((line) => line.trim().split(/\s+/))).toEqual([
      ['NAME', 'LEDGERS', 'PROTECTED'],
      ['italian-gaap', '-', 'yes'],
      ['us-gaap', '-', 'no'],
    ]);
  });

  it('account list prints the accounts of the book in a table and passes limit and cursor', async () => {
    const list = vi.fn(async () => ok({
      items: [account({ code: '1500', name: 'Equipment', type: 'asset' }), account({ code: '1590', name: 'Accumulated depreciation', type: 'asset', normalBalance: 'credit' })],
      nextCursor: '',
    }));
    const calls = installAdmin({ book: { list } });
    await new CommandAccountList(...deps()).execute({ ...TARGET, limit: 50, cursor: '' });

    expect(calls).toMatchObject({ chart: 'italian-gaap', book: 'acme-srl' });
    expect(list).toHaveBeenCalledWith({ limit: 50, cursor: '' });
    const rows = lines(log)[0].split('\n').map((line) => line.trim());
    expect(rows[0].split(/\s+/)).toEqual(['CODE', 'NAME', 'TYPE', 'NORMAL', 'CURRENCY', 'STATUS']);
    expect(rows[1]).toMatch(/^1500\s+Equipment\s+asset\s+debit\s+EUR\s+active$/);
    expect(rows[2]).toMatch(/^1590\s+Accumulated depreciation\s+asset\s+credit\s+EUR\s+active$/);
  });

  it('account create prints the created account', async () => {
    const create = vi.fn(async () => ok({ outcome: 'created', account: account() }));
    installAdmin({ book: { create } });
    const file = writeJson('account.json', { code: '6100', name: 'Rent', type: 'expense', normalBalance: 'debit', currency: 'EUR', properties: {} });
    await new CommandAccountCreate(...deps()).execute({ ...TARGET, filePath: file });

    expect(create).toHaveBeenCalledWith({ code: '6100', name: 'Rent', type: 'expense', normalBalance: 'debit', currency: 'EUR', properties: {} });
    expect(lines(log)).toEqual(['Created account 6100 (Rent) in book acme-srl of chart italian-gaap.']);
  });

  it('account create reports an existing account with the same values', async () => {
    installAdmin({ book: { create: vi.fn(async () => ok({ outcome: 'existing', account: account() })) } });
    const file = writeJson('account.json', { code: '6100' });
    await new CommandAccountCreate(...deps()).execute({ ...TARGET, filePath: file });

    expect(lines(log)).toEqual(['Account 6100 (Rent) already exists with these values in book acme-srl of chart italian-gaap.']);
    expect(process.exitCode).toBeUndefined();
  });

  it('account create names the conflicting fields', async () => {
    installAdmin({ book: { create: vi.fn(async () => err(new WaldeChartError('account-conflict', 'account "6100" in book "acme-srl" exists with different values of: type, currency', { fields: ['type', 'currency'] }))) } });
    const file = writeJson('account.json', { code: '6100' });
    await new CommandAccountCreate(...deps()).execute({ ...TARGET, filePath: file });

    expect(lines(error)).toEqual(['Account 6100 exists with another type, normalBalance, or currency: type, currency.']);
    expect(process.exitCode).toBe(1);
  });

  it('account create refuses a file that is not a JSON object', async () => {
    installAdmin({});
    const file = writeJson('account.json', [1, 2]);
    await expect(new CommandAccountCreate(...deps()).execute({ ...TARGET, filePath: file })).rejects.toThrow(UserError);
  });

  it('account get prints the account as JSON', async () => {
    installAdmin({ account: { get: vi.fn(async () => ok(some(account()))) } });
    await new CommandAccountGet(...deps()).execute({ ...TARGET, code: '6100' });

    expect(JSON.parse(lines(log)[0])).toEqual(account());
  });

  it('account get names a missing account', async () => {
    installAdmin({ account: { get: vi.fn(async () => ok(none())) } });
    await new CommandAccountGet(...deps()).execute({ ...TARGET, code: '9999' });

    expect(lines(error)).toEqual(['No account "9999" in book "acme-srl" of chart "italian-gaap".']);
    expect(process.exitCode).toBe(1);
  });

  it('account rename prints the new name', async () => {
    const rename = vi.fn(async () => ok(account({ name: 'Office rent' })));
    installAdmin({ account: { rename } });
    await new CommandAccountRename(...deps()).execute({ ...TARGET, code: '6100', name: 'Office rent' });

    expect(rename).toHaveBeenCalledWith({ name: 'Office rent' });
    expect(lines(log)).toEqual(['Renamed account 6100 to Office rent in book acme-srl of chart italian-gaap.']);
  });

  it('account set-properties and patch-properties send the file and print the update', async () => {
    const set = vi.fn(async () => ok(account()));
    const patch = vi.fn(async () => ok(account()));
    installAdmin({ properties: { set, patch } });
    const file = writeJson('patch.json', { reporting: { tags: ['opex'] } });

    await new CommandAccountSetProperties(...deps()).execute({ ...TARGET, code: '6100', filePath: file });
    await new CommandAccountPatchProperties(...deps()).execute({ ...TARGET, code: '6100', filePath: file });

    expect(set).toHaveBeenCalledWith({ reporting: { tags: ['opex'] } });
    expect(patch).toHaveBeenCalledWith({ reporting: { tags: ['opex'] } });
    expect(lines(log)).toEqual([
      'Replaced the properties of account 6100 in book acme-srl of chart italian-gaap.',
      'Updated the properties of account 6100 in book acme-srl of chart italian-gaap.',
    ]);
  });

  it('account patch-properties prints a refused schema with its reason', async () => {
    installAdmin({ properties: { patch: vi.fn(async () => err(new WaldeChartError('properties-schema-mismatch', 'reporting.statement must be one of balance-sheet, income-statement.'))) } });
    const file = writeJson('patch.json', { reporting: { statement: 'cash' } });
    await new CommandAccountPatchProperties(...deps()).execute({ ...TARGET, code: '6100', filePath: file });

    expect(lines(error)).toEqual(['Properties refused: properties-schema-mismatch: reporting.statement must be one of balance-sheet, income-statement.']);
    expect(process.exitCode).toBe(1);
  });

  it('account set-properties prints properties that are too large', async () => {
    installAdmin({ properties: { set: vi.fn(async () => err(new WaldeChartError('properties-too-large', 'the properties are 300000 bytes; at most 262144.'))) } });
    const file = writeJson('properties.json', {});
    await new CommandAccountSetProperties(...deps()).execute({ ...TARGET, code: '6100', filePath: file });

    expect(lines(error)).toEqual(['Properties refused: properties-too-large: the properties are 300000 bytes; at most 262144.']);
  });

  it('account deactivate and reactivate print the change', async () => {
    installAdmin({ account: {
      deactivate: vi.fn(async () => ok(account({ status: 'deactivated' }))),
      reactivate: vi.fn(async () => ok(account())),
    } });
    await new CommandAccountDeactivate(...deps()).execute({ ...TARGET, code: '6100' });
    await new CommandAccountReactivate(...deps()).execute({ ...TARGET, code: '6100' });

    expect(lines(log)).toEqual([
      'Deactivated account 6100 in book acme-srl of chart italian-gaap.',
      'Reactivated account 6100 in book acme-srl of chart italian-gaap.',
    ]);
  });

  it('a mutation on a missing account names it', async () => {
    installAdmin({ account: { deactivate: vi.fn(async () => err(new WaldeChartError('account-not-found', 'No account.'))) } });
    await new CommandAccountDeactivate(...deps()).execute({ ...TARGET, code: '7777' });

    expect(lines(error)).toEqual(['No account "7777" in book "acme-srl" of chart "italian-gaap".']);
    expect(process.exitCode).toBe(1);
  });

  it('an unknown chart lists the charts of the site', async () => {
    installAdmin({ book: { list: vi.fn(async () => err(new WaldeChartError('not-found', 'No chart "eu-gaap".'))) } });
    await new CommandAccountList(...deps()).execute({ ...TARGET, chart: 'eu-gaap' });

    expect(lines(error)).toEqual(['No chart "eu-gaap" on this site. Charts: italian-gaap, us-gaap.']);
    expect(process.exitCode).toBe(1);
  });

  it('every account command needs --chart and --book', async () => {
    await expect(new CommandAccountList(...deps()).execute({ book: 'acme-srl' }))
      .rejects.toThrow('walde account list needs --chart <chart> and --book <book>.');
    await expect(new CommandAccountDeactivate(...deps()).execute({ chart: 'italian-gaap', code: '6100' }))
      .rejects.toThrow('walde account deactivate needs --chart <chart> and --book <book>.');
  });

  it('a missing permission prints the existing message', async () => {
    installAdmin({ account: { rename: vi.fn(async () => err(new WaldeForbiddenError('Forbidden: dev.chart.manage'))) } });
    await new CommandAccountRename(...deps()).execute({ ...TARGET, code: '6100', name: 'X' });

    expect(lines(error)).toEqual(['✗ Error: Forbidden: dev.chart.manage']);
    expect(process.exitCode).toBe(1);
  });
});
