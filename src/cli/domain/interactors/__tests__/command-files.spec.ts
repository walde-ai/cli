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
  type SiteFileStore,
  type WaldeAdmin,
  type WaldeAdminConfigData,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { CommandFilesCreate } from '@/cli/domain/interactors/command-files-create';
import { CommandFilesDelete } from '@/cli/domain/interactors/command-files-delete';
import { CommandFilesGet } from '@/cli/domain/interactors/command-files-get';
import { CommandFilesList } from '@/cli/domain/interactors/command-files-list';
import { CommandFilesLs } from '@/cli/domain/interactors/command-files-ls';
import { CommandFilesPut } from '@/cli/domain/interactors/command-files-put';
import { contentTypeOfFile, type FilesCommandDependencies } from '@/cli/domain/interactors/files-command-context';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IFilesPresenter } from '@/cli/domain/ports/presenters/i-files-presenter';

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

const AVATARS: SiteFileStore = { name: 'avatars', access: 'public', accept: ['image/png'], maxSizeBytes: 8, terminationProtection: true };
const FILE = { path: 'users/ada.png', size: 4, contentType: 'image/png', modifiedAt: '2026-12-18T10:12:09.000Z' };

function makePresenter(): IFilesPresenter {
  return {
    presentFilesCreated: vi.fn(),
    presentFileStores: vi.fn(),
    presentFilesPage: vi.fn(),
    presentFileSaved: vi.fn(),
    presentFile: vi.fn(),
    presentFileDownloaded: vi.fn(),
    requestDeleteConfirmation: vi.fn(async () => true),
    presentFileDeleted: vi.fn(),
    presentDeletionCancelled: vi.fn(),
    presentFileStoreNotFound: vi.fn(),
    presentFileNotFound: vi.fn(),
    presentContentTypeRefused: vi.fn(),
    presentUnknownContentType: vi.fn(),
    presentFileTooLarge: vi.fn(),
    presentInvalidPath: vi.fn(),
    presentError: vi.fn(),
  };
}

function makeDeps(presenter: IFilesPresenter): FilesCommandDependencies {
  return {
    credentialsProvider: {} as CredentialsProvider,
    presenter,
    workspaceConfigRepo: { findWorkspace: vi.fn(async () => null) } as unknown as WorkspaceConfigRepo,
    resolveTarget: { execute: vi.fn(async () => ({ siteId: 'site-1', source: 'site-id' as const })) } as unknown as ResolveTarget,
    configLoader: { execute: vi.fn(async () => new Config(SETTINGS)) } as ILoadConfig,
  };
}

interface StoreCalls {
  put?: unknown;
  list?: unknown;
  cursor?: unknown;
  delete?: unknown;
  download?: unknown;
}

function adminWith(store: Record<string, unknown>, stores: SiteFileStore[] = [AVATARS]): WaldeAdmin {
  return {
    site: () => ({
      files: () => ({
        list: () => ({ resolve: async () => ok(stores) }),
        store: () => store,
      }),
    }),
  } as unknown as WaldeAdmin;
}

describe('the walde files interactors', () => {
  let tempDir: string;

  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-files-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('create scaffolds through the workspace and presents the file and class, refusing a public store without --accept', async () => {
    fs.writeFileSync(path.join(tempDir, 'walde.json'), '{}');
    const presenter = makePresenter();
    await new CommandFilesCreate(presenter).execute({ name: 'Avatars', public: true, accept: ['image/png'], targetPath: tempDir });
    expect(presenter.presentFilesCreated).toHaveBeenCalledWith({ name: 'Avatars', fileName: 'dev/cloud/src/files/avatars.ts', className: 'Avatars' });
    await expect(new CommandFilesCreate(presenter).execute({ name: 'Photos', public: true, targetPath: tempDir }))
      .rejects.toThrow('A public file store declares the content types it accepts; pass --accept <contentType> at least once.');
    await expect(new CommandFilesCreate(presenter).execute({ name: 'Avatars', targetPath: tempDir }))
      .rejects.toThrow('dev/cloud/src/files/avatars.ts already exists.');
  });

  it('list presents the stores', async () => {
    const presenter = makePresenter();
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminWith({}));
    await new CommandFilesList(makeDeps(presenter)).execute({ siteId: 'site-1' });
    expect(presenter.presentFileStores).toHaveBeenCalledWith([AVATARS]);
  });

  it('ls lists a prefix, follows a cursor, and names a missing store', async () => {
    const presenter = makePresenter();
    const calls: StoreCalls = {};
    const page = { items: [{ path: FILE.path, size: 4, modifiedAt: FILE.modifiedAt }], nextCursor: '' };
    const listing = { cursor: (cursor: string) => { calls.cursor = cursor; return listing; }, resolve: async () => ok(page) };
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminWith({ list: (params: unknown) => { calls.list = params; return listing; } }));
    await new CommandFilesLs(makeDeps(presenter)).execute({ storeName: 'avatars', prefix: 'users/', cursor: 'c1', siteId: 'site-1' });
    expect(calls).toEqual({ list: { prefix: 'users/' }, cursor: 'c1' });
    expect(presenter.presentFilesPage).toHaveBeenCalledWith({ storeName: 'avatars', prefix: 'users/', page, json: false });

    const missing = { cursor: () => missing, resolve: async () => err('files/not-found: no file store avatars') };
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminWith({ list: () => missing }));
    await new CommandFilesLs(makeDeps(presenter)).execute({ storeName: 'avatars', siteId: 'site-1' });
    expect(presenter.presentFileStoreNotFound).toHaveBeenCalledWith({ storeName: 'avatars', siteId: 'site-1' });
  });

  it('put derives the content type from the extension and saves the file', async () => {
    const presenter = makePresenter();
    const filePath = path.join(tempDir, 'grace.png');
    fs.writeFileSync(filePath, 'png!');
    const calls: StoreCalls = {};
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminWith({ put: (params: unknown) => { calls.put = params; return { resolve: async () => ok(FILE) }; } }));
    await new CommandFilesPut(makeDeps(presenter)).execute({ storeName: 'avatars', path: 'users/grace.png', file: filePath, siteId: 'site-1' });
    expect(calls.put).toEqual({ path: 'users/grace.png', file: filePath, contentType: 'image/png' });
    expect(presenter.presentFileSaved).toHaveBeenCalledWith({ storeName: 'avatars', path: 'users/grace.png' });
  });

  it('put refuses an unknown extension, an invalid path, a file over the limit, a missing store and a refused content type', async () => {
    const presenter = makePresenter();
    const data = path.join(tempDir, 'data.bin');
    fs.writeFileSync(data, 'x');
    const big = path.join(tempDir, 'big.png');
    fs.writeFileSync(big, '123456789');
    const small = path.join(tempDir, 'small.png');
    fs.writeFileSync(small, 'x');
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminWith({ put: () => ({ resolve: async () => err('files/content-type-refused: image/png') }) }));
    const put = new CommandFilesPut(makeDeps(presenter));

    await put.execute({ storeName: 'avatars', path: 'a.bin', file: data, siteId: 'site-1' });
    expect(presenter.presentUnknownContentType).toHaveBeenCalledWith(data);
    await put.execute({ storeName: 'avatars', path: '../a.png', file: small, siteId: 'site-1' });
    expect(presenter.presentInvalidPath).toHaveBeenCalledWith('../a.png');
    await put.execute({ storeName: 'avatars', path: 'big.png', file: big, siteId: 'site-1' });
    expect(presenter.presentFileTooLarge).toHaveBeenCalledWith({ filePath: big, size: 9, storeName: 'avatars', maxSizeBytes: 8 });
    await put.execute({ storeName: 'avatars', path: 'small.png', file: small, contentType: 'image/png', siteId: 'site-1' });
    expect(presenter.presentContentTypeRefused).toHaveBeenCalledWith({ storeName: 'avatars', contentType: 'image/png' });
    await put.execute({ storeName: 'photos', path: 'small.png', file: small, siteId: 'site-1' });
    expect(presenter.presentFileStoreNotFound).toHaveBeenCalledWith({ storeName: 'photos', siteId: 'site-1' });
  });

  it('get prints the metadata, downloads with --out, and names a missing file', async () => {
    const presenter = makePresenter();
    const calls: StoreCalls = {};
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminWith({
      get: (params: { path: string }) => ({ resolve: async () => ok(params.path === FILE.path ? some(FILE) : none()) }),
      download: (params: unknown) => { calls.download = params; return { resolve: async () => ok(params) }; },
    }));
    const get = new CommandFilesGet(makeDeps(presenter));
    await get.execute({ storeName: 'avatars', path: FILE.path, siteId: 'site-1' });
    expect(presenter.presentFile).toHaveBeenCalledWith(FILE);
    await get.execute({ storeName: 'avatars', path: 'users/none.png', siteId: 'site-1' });
    expect(presenter.presentFileNotFound).toHaveBeenCalledWith({ storeName: 'avatars', path: 'users/none.png' });
    await get.execute({ storeName: 'avatars', path: FILE.path, out: './ada.png', siteId: 'site-1' });
    expect(calls.download).toEqual({ path: FILE.path, destPath: './ada.png' });
    expect(presenter.presentFileDownloaded).toHaveBeenCalledWith({ storeName: 'avatars', path: FILE.path, destPath: './ada.png' });

    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminWith({ download: () => ({ resolve: async () => err('files/file-not-found: users/x.png') }) }));
    await new CommandFilesGet(makeDeps(presenter)).execute({ storeName: 'avatars', path: 'users/x.png', out: './x.png', siteId: 'site-1' });
    expect(presenter.presentFileNotFound).toHaveBeenCalledWith({ storeName: 'avatars', path: 'users/x.png' });
  });

  it('delete deletes with --confirm, asks without it, and cancels on a no', async () => {
    const presenter = makePresenter();
    const calls: StoreCalls = {};
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminWith({ delete: (params: unknown) => { calls.delete = params; return { resolve: async () => ok(undefined) }; } }));
    await new CommandFilesDelete(makeDeps(presenter)).execute({ storeName: 'avatars', path: 'users/grace.png', confirm: true, siteId: 'site-1' });
    expect(presenter.requestDeleteConfirmation).not.toHaveBeenCalled();
    expect(calls.delete).toEqual({ path: 'users/grace.png' });
    expect(presenter.presentFileDeleted).toHaveBeenCalledWith({ storeName: 'avatars', path: 'users/grace.png' });

    vi.mocked(presenter.requestDeleteConfirmation).mockResolvedValueOnce(false);
    await new CommandFilesDelete(makeDeps(presenter)).execute({ storeName: 'avatars', path: 'users/grace.png', siteId: 'site-1' });
    expect(presenter.presentDeletionCancelled).toHaveBeenCalled();
  });

  it('derives a content type from the common extensions, case ignored, and none for others', () => {
    expect(contentTypeOfFile('./photo.JPG')).toBe('image/jpeg');
    expect(contentTypeOfFile('./doc.pdf')).toBe('application/pdf');
    expect(contentTypeOfFile('./data.bin')).toBeNull();
    expect(contentTypeOfFile('./README')).toBeNull();
  });
});
