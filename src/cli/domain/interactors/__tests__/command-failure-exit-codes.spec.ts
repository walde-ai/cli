import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, SiteState, WaldeUnexpectedError, err, ok } from '@walde.ai/sdk';

import { Credentials } from '@/cli/domain/entities/credentials';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { ISitePresenter } from '@/cli/domain/ports/presenters/i-site-presenter';
import { CredentialsPresenterV1 } from '@/cli/infra/presenters/credentials-presenter-v1';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';
import { UiPresenterV1 } from '@/cli/infra/presenters/ui-presenter-v1';
import { CommandGetCredentials } from '../command-get-credentials';
import { CommandSiteDelete } from '../command-site-delete';
import { CommandUiPush } from '../command-ui-push';
import { CommandAssetDelete } from '../command-asset-delete';
import { SiteSelector } from '../site-selector';
import { UserError } from '@/cli/domain/exceptions';
import { ProjectPresenterV1 } from '@/cli/infra/presenters/project-presenter-v1';
import type { ResolveTarget } from '../resolve-target';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const spinner = { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
const progress = { start: vi.fn(), update: vi.fn(), stop: vi.fn() };
const configLoader = {
  execute: vi.fn(async () => ({ settings: { endpoint: 'http://api', clientId: 'c', region: 'eu-west-1' } })),
} as unknown as ILoadConfig;

describe('failure paths exit non-zero', () => {
  let originalExitCode: typeof process.exitCode;
  let errors: string[];
  let logs: string[];

  beforeEach(() => {
    originalExitCode = process.exitCode;
    process.exitCode = undefined;
    errors = [];
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    });
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      errors.push(args.map(String).join(' '));
    });
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
    vi.restoreAllMocks();
    vi.mocked(MakeWaldeAdmin).mockReset();
  });

  it('walde ui push exits 1 and names the cause when upload credentials are refused', async () => {
    const uiDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-ui-push-'));
    fs.writeFileSync(path.join(uiDir, 'index.html'), 'page');
    const refused = new WaldeUnexpectedError(
      'Failed to request UI upload credentials',
      new Error('Site not-a-site not found'),
    );
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: () => ({ uploadUiFromFolder: () => ({ resolve: async () => err(refused) }) }),
    } as never);
    const resolveTarget = { execute: vi.fn(async () => ({ siteId: 'not-a-site' })) } as unknown as ResolveTarget;

    await new CommandUiPush(
      {} as never,
      new UiPresenterV1(spinner, progress, DefaultPresenterConfig),
      {} as never,
      resolveTarget,
      configLoader,
    ).execute({ path: uiDir, siteId: 'not-a-site' });

    expect(process.exitCode).toBe(1);
    expect(errors.join('\n')).toContain('Failed to request UI upload credentials: Site not-a-site not found');
    fs.rmSync(uiDir, { recursive: true, force: true });
  });

  it('walde ui push refuses a missing --path with a message instead of a raw ENOENT', async () => {
    await expect(
      new CommandUiPush(
        {} as never,
        new UiPresenterV1(spinner, progress, DefaultPresenterConfig),
        {} as never,
        {} as never,
        configLoader,
      ).execute({ path: '/definitely/not/here', siteId: 's1' }),
    ).rejects.toThrow('UI path /definitely/not/here does not exist');
  });

  it('walde credentials get exits 1 when there are no credentials', async () => {
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      credentials: () => ({ get: () => ({ resolve: async () => err('no credentials') }) }),
    } as never);

    const nobody = { retrieve: async () => new Credentials('', '', ''), save: vi.fn() };
    await new CommandGetCredentials(nobody, configLoader, { parse: vi.fn() } as never, new CredentialsPresenterV1(spinner)).execute(undefined);

    expect(process.exitCode).toBe(1);
    expect(errors.join('\n')).toContain('No credentials found');
    expect(logs).toEqual([]);
  });

  describe('walde site delete', () => {
    function makePresenter(): ISitePresenter & { errors: string[]; requested: string[]; alreadyDeleted: string[] } {
      const errorsSeen: string[] = [];
      const requested: string[] = [];
      const alreadyDeleted: string[] = [];
      return {
        errors: errorsSeen,
        requested,
        alreadyDeleted,
        presentAlreadyDeleted: (siteId: string) => alreadyDeleted.push(siteId),
        presentError: (message: string) => {
          errorsSeen.push(message);
          process.exitCode = 1;
        },
        presentDeletionRequested: (siteId: string) => requested.push(siteId),
        requestDeleteConfirmation: vi.fn(async () => true),
        startLoading: vi.fn(),
        stopLoading: vi.fn(),
        presentDeletionCancelled: vi.fn(),
        presentSiteDeleted: vi.fn(),
      } as unknown as ISitePresenter & { errors: string[]; requested: string[]; alreadyDeleted: string[] };
    }

    it('treats a site that is already deleted as a no-op: no prompt, no request, exit 0', async () => {
      const deleteFn = vi.fn();
      vi.mocked(MakeWaldeAdmin).mockReturnValue({
        site: () => ({
          get: () => ({ resolve: async () => ok({ id: 's1', state: SiteState.DELETED }) }),
          delete: deleteFn,
        }),
      } as never);
      const presenter = makePresenter();

      await new CommandSiteDelete({} as never, presenter, configLoader).execute('s1', {});

      expect(deleteFn).not.toHaveBeenCalled();
      expect(presenter.requestDeleteConfirmation).not.toHaveBeenCalled();
      expect(presenter.alreadyDeleted).toEqual(['s1']);
      expect(presenter.errors).toEqual([]);
      expect(process.exitCode).toBeUndefined();
    });

    it('reports a no-op when the API answers the site as already deleted', async () => {
      vi.mocked(MakeWaldeAdmin).mockReturnValue({
        site: () => ({
          get: () => ({ resolve: async () => ok({ id: 's1', state: SiteState.DELETE_REQUESTED }) }),
          delete: () => ({ resolve: async () => ok({ id: 's1', state: SiteState.DELETED }) }),
        }),
      } as never);
      const presenter = makePresenter();

      await new CommandSiteDelete({} as never, presenter, configLoader).execute('s1', { confirm: true });

      expect(presenter.alreadyDeleted).toEqual(['s1']);
      expect(presenter.requested).toEqual([]);
      expect(process.exitCode).toBeUndefined();
    });

    it('requests the deletion of a live site', async () => {
      const deleteFn = vi.fn(() => ({ resolve: async () => ok({ id: 's1', state: SiteState.DELETE_REQUESTED }) }));
      vi.mocked(MakeWaldeAdmin).mockReturnValue({
        site: () => ({
          get: () => ({ resolve: async () => ok({ id: 's1', state: SiteState.UPDATED }) }),
          delete: deleteFn,
        }),
      } as never);
      const presenter = makePresenter();

      await new CommandSiteDelete({} as never, presenter, configLoader).execute('s1', { confirm: true });

      expect(deleteFn).toHaveBeenCalledTimes(1);
      expect(presenter.requested).toEqual(['s1']);
      expect(process.exitCode).toBeUndefined();
    });
  });

  describe('walde asset delete', () => {
    function makeAssetPresenter() {
      return {
        showNothingToDelete: vi.fn(),
        showDeleted: vi.fn(),
        showStarting: vi.fn(),
        showError: vi.fn(),
        showWarning: vi.fn(),
        requestDeleteConfirmation: vi.fn(async () => true),
        presentDeletionCancelled: vi.fn(),
      };
    }
    const resolveTarget = { execute: vi.fn(async () => ({ siteId: 's1' })) } as unknown as ResolveTarget;

    function mockSite(keys: string[], deleteFn: ReturnType<typeof vi.fn>): void {
      vi.mocked(MakeWaldeAdmin).mockReturnValue({
        site: () => ({
          assets: () => ({ resolve: async () => ok({ entries: keys.map((key) => ({ key, size: 1, lastModified: '' })), basePath: '' }) }),
          asset: () => ({ delete: deleteFn }),
          invalidateCache: () => ({ resolve: async () => ok(undefined) }),
        }),
      } as never);
    }

    it('says nothing was there to delete for a key the manifest does not hold, without prompting or deleting (exit 0)', async () => {
      const deleteFn = vi.fn();
      mockSite(['other.pdf'], deleteFn);
      const presenter = makeAssetPresenter();

      await new CommandAssetDelete({} as never, presenter as never, {} as never, resolveTarget, configLoader)
        .execute({ key: 'missing.pdf', siteId: 's1' });

      expect(presenter.showNothingToDelete).toHaveBeenCalledWith('missing.pdf');
      expect(presenter.requestDeleteConfirmation).not.toHaveBeenCalled();
      expect(deleteFn).not.toHaveBeenCalled();
      expect(presenter.showDeleted).not.toHaveBeenCalled();
      expect(process.exitCode).toBeUndefined();
    });

    it('deletes an existing key without printing an upload line', async () => {
      const deleteFn = vi.fn(() => ({ resolve: async () => ok(undefined) }));
      mockSite(['doc.pdf'], deleteFn);
      const presenter = makeAssetPresenter();

      await new CommandAssetDelete({} as never, presenter as never, {} as never, resolveTarget, configLoader)
        .execute({ key: 'doc.pdf', siteId: 's1', confirm: true });

      expect(deleteFn).toHaveBeenCalledTimes(1);
      expect(presenter.showDeleted).toHaveBeenCalledWith('doc.pdf');
      expect(presenter.showStarting).not.toHaveBeenCalled();
    });
  });

  it('a failed site creation in the site selector prints to stderr and fails with a UserError', async () => {
    const presenter = new ProjectPresenterV1(spinner, {} as never, DefaultPresenterConfig);
    const walde = { sites: () => ({ create: () => ({ resolve: async () => err('quota reached') }) }) };

    await expect(
      new SiteSelector(presenter).selectOrCreate(walde, { createSiteName: 'new', createSiteRegion: 'eu-west-1' }),
    ).rejects.toBeInstanceOf(UserError);
    expect(errors.join('\n')).toContain('Site creation failed');
    expect(logs.join('\n')).not.toContain('Site creation failed');
  });
});
