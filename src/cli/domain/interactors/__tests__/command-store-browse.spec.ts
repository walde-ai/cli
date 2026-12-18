import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MakeWaldeAdmin,
  err,
  none,
  ok,
  some,
  type CredentialsProvider,
  type S3ClientFactory,
  type SiteStoreSummary,
  type WaldeAdmin,
  type WaldeAdminConfigData,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { CommandStoreDelete } from '@/cli/domain/interactors/command-store-delete';
import { CommandStoreGet } from '@/cli/domain/interactors/command-store-get';
import { CommandStoreList } from '@/cli/domain/interactors/command-store-list';
import { CommandStorePut } from '@/cli/domain/interactors/command-store-put';
import { CommandStoreScan } from '@/cli/domain/interactors/command-store-scan';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IStorePresenter } from '@/cli/domain/ports/presenters/i-store-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

const LEADS_SUMMARY: SiteStoreSummary = {
  name: 'leads',
  tableName: 'site-1-store-leads',
  partitionKey: 'email',
  sortKey: '',
  indexes: [],
  terminationProtection: true,
  schemaVersion: '2026-12-05',
  schemaVersionCount: 1,
  jsonSchema: {},
  approximateItemCount: 1240,
  approximateSizeBytes: 393216,
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
};

const INVOICES_SUMMARY: SiteStoreSummary = {
  ...LEADS_SUMMARY,
  name: 'invoices',
  tableName: 'site-1-store-invoices',
  partitionKey: 'customerId',
  sortKey: 'invoiceId',
  indexes: [{ name: 'byStatus', partitionKey: 'status', sortKey: 'issuedAt', status: 'active' }],
};

function makePresenter(): IStorePresenter {
  return {
    presentStores: vi.fn(),
    presentScanPage: vi.fn(),
    presentDocument: vi.fn(),
    presentDocumentNotFound: vi.fn(),
    presentDocumentSaved: vi.fn(),
    presentSchemaMismatch: vi.fn(),
    requestDeleteConfirmation: vi.fn(async () => true),
    presentDocumentDeleted: vi.fn(),
    presentDeletionCancelled: vi.fn(),
    presentStoreNotFound: vi.fn(),
    presentError: vi.fn(),
  };
}

function makeDeps(presenter: IStorePresenter) {
  const credentialsProvider = {} as CredentialsProvider;
  const workspaceConfigRepo = { findWorkspace: vi.fn(async () => null) } as unknown as WorkspaceConfigRepo;
  const resolveTarget = { execute: vi.fn(async () => ({ siteId: 'site-1', source: 'site-id' as const })) } as unknown as ResolveTarget;
  const configLoader: ILoadConfig = { execute: vi.fn(async () => new Config(SETTINGS)) };
  return { credentialsProvider, presenter, workspaceConfigRepo, resolveTarget, configLoader };
}

describe('CLI store browse interactors', () => {
  let tempDir: string;

  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-store-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('CommandStoreList lists stores and presents them', async () => {
    const presenter = makePresenter();
    const deps = makeDeps(presenter);
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: () => ({
        stores: () => ({
          list: () => ({ resolve: async () => ok([LEADS_SUMMARY]) }),
        }),
      }),
    } as unknown as WaldeAdmin);

    await new CommandStoreList(
      deps.credentialsProvider,
      presenter,
      deps.workspaceConfigRepo,
      deps.resolveTarget,
      deps.configLoader,
    ).execute({ siteId: 'site-1' });

    expect(presenter.presentStores).toHaveBeenCalledWith([LEADS_SUMMARY]);
  });

  it('CommandStoreScan resolves partition key from list, scans with defaults/options, and presents the page', async () => {
    const presenter = makePresenter();
    const deps = makeDeps(presenter);
    const limitFn = vi.fn();
    const cursorFn = vi.fn();
    const searchFn = vi.fn();
    const page = { items: [{ email: 'ada@example.com', firstName: 'Ada' }], nextCursor: 'cur-1' };
    const chain = {
      limit: (n: number) => {
        limitFn(n);
        return chain;
      },
      cursor: (c: string) => {
        cursorFn(c);
        return chain;
      },
      search: (s: string) => {
        searchFn(s);
        return chain;
      },
      resolve: async () => ok(page),
    };
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: () => ({
        stores: () => ({
          list: () => ({ resolve: async () => ok([LEADS_SUMMARY]) }),
          store: () => ({ scan: () => chain }),
        }),
      }),
    } as unknown as WaldeAdmin);

    await new CommandStoreScan(
      deps.credentialsProvider,
      presenter,
      deps.workspaceConfigRepo,
      deps.resolveTarget,
      deps.configLoader,
    ).execute({ storeName: 'leads', limit: 3, search: 'ada', siteId: 'site-1' });

    expect(limitFn).toHaveBeenCalledWith(3);
    expect(cursorFn).toHaveBeenCalledWith('');
    expect(searchFn).toHaveBeenCalledWith('ada');
    expect(presenter.presentScanPage).toHaveBeenCalledWith({
      storeName: 'leads',
      partitionKey: 'email',
      page,
      limit: 3,
      limitSpecified: true,
      search: 'ada',
      json: false,
    });
  });

  it('CommandStoreGet handles found, missing, and unknown store', async () => {
    const presenter = makePresenter();
    const deps = makeDeps(presenter);
    const itemSpy = vi.fn((key: Record<string, string>) => ({
      get: () => ({
        resolve: async () =>
          key.email === 'ada@example.com'
            ? ok(some({ email: 'ada@example.com', firstName: 'Ada' }))
            : ok(none()),
      }),
    }));
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: () => ({
        stores: () => ({
          list: () => ({ resolve: async () => ok([LEADS_SUMMARY]) }),
          store: () => ({ item: itemSpy }),
        }),
      }),
    } as unknown as WaldeAdmin);

    const get = new CommandStoreGet(
      deps.credentialsProvider,
      presenter,
      deps.workspaceConfigRepo,
      deps.resolveTarget,
      deps.configLoader,
    );

    await get.execute({ storeName: 'leads', key: 'ada@example.com', siteId: 'site-1' });
    expect(itemSpy).toHaveBeenCalledWith({ email: 'ada@example.com' });
    expect(presenter.presentDocument).toHaveBeenCalledWith({ email: 'ada@example.com', firstName: 'Ada' });

    await get.execute({ storeName: 'leads', key: 'missing@example.com', siteId: 'site-1' });
    expect(presenter.presentDocumentNotFound).toHaveBeenCalledWith({
      storeName: 'leads',
      partitionKey: 'email',
      key: 'missing@example.com',
    });

    await get.execute({ storeName: 'unknown', key: 'x', siteId: 'site-1' });
    expect(presenter.presentStoreNotFound).toHaveBeenCalledWith('unknown');
  });

  it('CommandStorePut saves valid JSON file and routes schema mismatch to presentSchemaMismatch', async () => {
    const filePath = path.join(tempDir, 'ada.json');
    fs.writeFileSync(filePath, JSON.stringify({ email: 'ada@example.com', firstName: 'Ada' }), 'utf-8');

    const presenter = makePresenter();
    const deps = makeDeps(presenter);
    const putResolve = vi
      .fn()
      .mockResolvedValueOnce(ok({ email: 'ada@example.com', firstName: 'Ada', schemaVersion: '2026-12-05' }))
      .mockResolvedValueOnce(err('store/schema-mismatch: lastName (expected string); subscribedAt (required)'));

    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: () => ({
        stores: () => ({
          list: () => ({ resolve: async () => ok([LEADS_SUMMARY]) }),
          store: () => ({ put: () => ({ resolve: putResolve }) }),
        }),
      }),
    } as unknown as WaldeAdmin);

    const put = new CommandStorePut(
      deps.credentialsProvider,
      presenter,
      deps.workspaceConfigRepo,
      deps.resolveTarget,
      deps.configLoader,
    );

    await put.execute({ storeName: 'leads', filePath, siteId: 'site-1' });
    expect(presenter.presentDocumentSaved).toHaveBeenCalledWith({ storeName: 'leads', keyValue: 'ada@example.com' });

    await put.execute({ storeName: 'leads', filePath, siteId: 'site-1' });
    expect(presenter.presentSchemaMismatch).toHaveBeenCalledWith({
      storeName: 'leads',
      schemaVersion: '2026-12-05',
      errorMessage: 'store/schema-mismatch: lastName (expected string); subscribedAt (required)',
    });
  });

  it('CommandStoreDelete prompts unless --confirm, cancels on decline, and deletes on confirmation', async () => {
    const presenter = makePresenter();
    const deps = makeDeps(presenter);
    const deleteResolve = vi.fn(async () => ok(undefined));

    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: () => ({
        stores: () => ({
          list: () => ({ resolve: async () => ok([LEADS_SUMMARY]) }),
          store: () => ({ item: () => ({ delete: () => ({ resolve: deleteResolve }) }) }),
        }),
      }),
    } as unknown as WaldeAdmin);

    const del = new CommandStoreDelete(
      deps.credentialsProvider,
      presenter,
      deps.workspaceConfigRepo,
      deps.resolveTarget,
      deps.configLoader,
    );

    vi.mocked(presenter.requestDeleteConfirmation).mockResolvedValueOnce(false);
    await del.execute({ storeName: 'leads', key: 'ada@example.com', siteId: 'site-1' });
    expect(presenter.presentDeletionCancelled).toHaveBeenCalled();
    expect(deleteResolve).not.toHaveBeenCalled();

    await del.execute({ storeName: 'leads', key: 'ada@example.com', confirm: true, siteId: 'site-1' });
    expect(deleteResolve).toHaveBeenCalledTimes(1);
    expect(presenter.presentDocumentDeleted).toHaveBeenCalledWith({ storeName: 'leads', keyValue: 'ada@example.com' });
  });

  it('CommandStoreGet and CommandStoreDelete address a store with a sort key by both values and require --sort-key', async () => {
    const presenter = makePresenter();
    const deps = makeDeps(presenter);
    const itemSpy = vi.fn((_key: Record<string, string>) => ({
      get: () => ({ resolve: async () => ok(none()) }),
      delete: () => ({ resolve: async () => ok(undefined) }),
    }));
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: () => ({
        stores: () => ({
          list: () => ({ resolve: async () => ok([LEADS_SUMMARY, INVOICES_SUMMARY]) }),
          store: () => ({ item: itemSpy }),
        }),
      }),
    } as unknown as WaldeAdmin);

    const get = new CommandStoreGet(
      deps.credentialsProvider,
      presenter,
      deps.workspaceConfigRepo,
      deps.resolveTarget,
      deps.configLoader,
    );
    const del = new CommandStoreDelete(
      deps.credentialsProvider,
      presenter,
      deps.workspaceConfigRepo,
      deps.resolveTarget,
      deps.configLoader,
    );

    await get.execute({ storeName: 'invoices', key: 'cus_rossi', sortKey: '2026-0042', siteId: 'site-1' });
    expect(itemSpy).toHaveBeenLastCalledWith({ customerId: 'cus_rossi', invoiceId: '2026-0042' });
    expect(presenter.presentDocumentNotFound).toHaveBeenCalledWith({
      storeName: 'invoices',
      partitionKey: 'customerId / invoiceId',
      key: 'cus_rossi / 2026-0042',
    });

    await expect(get.execute({ storeName: 'invoices', key: 'cus_rossi', siteId: 'site-1' })).rejects.toThrow(
      'The store "invoices" has the sort key "invoiceId"; pass it with --sort-key <value>.',
    );
    await expect(
      get.execute({ storeName: 'leads', key: 'ada@example.com', sortKey: 'x', siteId: 'site-1' }),
    ).rejects.toThrow('The store "leads" has no sort key');

    await del.execute({ storeName: 'invoices', key: 'cus_rossi', sortKey: '2026-0042', confirm: true, siteId: 'site-1' });
    expect(itemSpy).toHaveBeenLastCalledWith({ customerId: 'cus_rossi', invoiceId: '2026-0042' });
    expect(presenter.presentDocumentDeleted).toHaveBeenCalledWith({ storeName: 'invoices', keyValue: 'cus_rossi / 2026-0042' });

    await expect(
      del.execute({ storeName: 'invoices', key: 'cus_rossi', confirm: true, siteId: 'site-1' }),
    ).rejects.toThrow('pass it with --sort-key <value>.');
  });
});
