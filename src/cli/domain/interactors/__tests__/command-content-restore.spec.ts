import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MakeWaldeAdmin, WaldeValidationError, ok, err } from '@walde.ai/sdk';
import type {
  CredentialsProvider,
  ProjectWorkspaceConfig,
  Result,
  S3ClientFactory,
  WaldeAdmin,
  WaldeAdminConfigData,
  WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { CommandContentRestore } from '@/cli/domain/interactors/command-content-restore';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IProjectRepository } from '@/cli/domain/ports/out/project-repository';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';

/**
 * `walde content restore <contentId>`: the interactor resolves the site the
 * way the publish command does (`--site-id`, else the workspace project's
 * stage), restores through the SDK's content repository, shows the
 * restored identity (name, key, state), and — like publish — invalidates
 * the site's cache afterwards unless `--no-cache-invalidation` is set. The
 * repository's rejection — the server's error for an unknown id —
 * propagates untouched, so the command runtime prints it and exits
 * non-zero, and nothing is invalidated.
 */

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const PROJECT_ID = 'proj-1';
const PROD_SITE_ID = 'site-prod';
const STAGING_SITE_ID = 'site-staging';

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

/** What the SDK's cache-invalidation future settles with. */
type InvalidationOutcome = Result<{ invalidationId: string }, Error>;

/** What the SDK's content repository answers a restore with. */
const RESTORED_FROM_SDK = {
  id: 'content-1',
  siteId: PROD_SITE_ID,
  name: 'Home page',
  key: 'home/main',
  state: 'PUBLISHED',
  formatId: 'native:post:v01',
};

function makeHarness() {
  const restoreContent = vi.fn<(siteId: string, params: { contentId: string }) => Promise<typeof RESTORED_FROM_SDK>>();
  restoreContent.mockResolvedValue(RESTORED_FROM_SDK);
  const resolveInvalidation = vi.fn<() => Promise<InvalidationOutcome>>();
  resolveInvalidation.mockResolvedValue(ok({ invalidationId: 'invalidation-1' }));
  const site = vi.fn(() => ({ invalidateCache: () => ({ resolve: resolveInvalidation }) }));
  const showRestored = vi.fn<IContentPresenter['showRestored']>();
  const showWarning = vi.fn<(message: string) => void>();
  const findWorkspace = vi.fn<WorkspaceConfigRepo['findWorkspace']>();
  findWorkspace.mockResolvedValue({ projectId: PROJECT_ID } as ProjectWorkspaceConfig);
  const getProject = vi.fn<IProjectRepository['get']>();
  getProject.mockResolvedValue({
    id: PROJECT_ID,
    name: 'Acme',
    state: 'ACTIVE',
    repositoryUrl: '',
    stages: [
      { name: 'prod', siteId: PROD_SITE_ID },
      { name: 'staging', siteId: STAGING_SITE_ID },
    ],
  });
  const loadConfig = vi.fn<ILoadConfig['execute']>();
  loadConfig.mockResolvedValue(new Config(SETTINGS));

  vi.mocked(MakeWaldeAdmin).mockReturnValue({ contentRepo: { restore: restoreContent }, site } as unknown as WaldeAdmin);

  const command = new CommandContentRestore(
    {} as CredentialsProvider,
    { showRestored, showWarning } as unknown as IContentPresenter,
    { findWorkspace } as unknown as WorkspaceConfigRepo,
    new ResolveTarget({ get: getProject } as unknown as IProjectRepository),
    { execute: loadConfig } as unknown as ILoadConfig
  );

  return { command, restoreContent, site, resolveInvalidation, showRestored, showWarning, findWorkspace, getProject, loadConfig };
}

/** The error a rejected execution settles with, failing the test when it resolves instead. */
async function rejectionOf(promise: Promise<void>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the command to reject, but it resolved');
    },
    (error: unknown) => error
  );
}

describe('CommandContentRestore', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
  });

  it('rejects a blank content id before touching the workspace or the SDK', async () => {
    const harness = makeHarness();

    const error = await rejectionOf(harness.command.execute({ contentId: '' }));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/Content ID is required/);
    expect(harness.findWorkspace).not.toHaveBeenCalled();
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
    expect(harness.restoreContent).not.toHaveBeenCalled();
  });

  it("restores on the workspace project's prod stage when no --site-id is given", async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: ' content-1 ' });

    expect(harness.findWorkspace).toHaveBeenCalledTimes(1);
    expect(harness.getProject).toHaveBeenCalledWith(PROJECT_ID);
    expect(vi.mocked(MakeWaldeAdmin)).toHaveBeenCalledWith(expect.objectContaining({ endpoint: SETTINGS.endpoint }));
    expect(harness.restoreContent).toHaveBeenCalledTimes(1);
    expect(harness.restoreContent).toHaveBeenCalledWith(PROD_SITE_ID, { contentId: 'content-1' });
  });

  it('--target resolves the named stage of the workspace project', async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1', target: 'staging' });

    expect(harness.restoreContent).toHaveBeenCalledWith(STAGING_SITE_ID, { contentId: 'content-1' });
  });

  it('--site-id bypasses the workspace and the project lookup', async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1', siteId: 'site-explicit' });

    expect(harness.findWorkspace).not.toHaveBeenCalled();
    expect(harness.getProject).not.toHaveBeenCalled();
    expect(harness.restoreContent).toHaveBeenCalledWith('site-explicit', { contentId: 'content-1' });
  });

  it('refuses without a workspace and without --site-id, like the publish command does', async () => {
    const harness = makeHarness();
    harness.findWorkspace.mockResolvedValue(null);

    const error = await rejectionOf(harness.command.execute({ contentId: 'content-1' }));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/No workspace detected and no --site-id provided/);
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
  });

  it('shows the restored identity: id, name, key, and state', async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1' });

    expect(harness.showRestored).toHaveBeenCalledTimes(1);
    expect(harness.showRestored).toHaveBeenCalledWith({
      id: 'content-1',
      name: 'Home page',
      key: 'home/main',
      state: 'PUBLISHED',
    });
  });

  it("invalidates the restored site's cache after the identity lines, like publish does", async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1', target: 'staging' });

    expect(harness.site).toHaveBeenCalledWith({ id: STAGING_SITE_ID });
    expect(harness.resolveInvalidation).toHaveBeenCalledTimes(1);
    expect(harness.showRestored.mock.invocationCallOrder[0]).toBeLessThan(harness.resolveInvalidation.mock.invocationCallOrder[0]);
    expect(harness.showWarning).not.toHaveBeenCalled();
  });

  it('--no-cache-invalidation skips the invalidation but still shows the identity', async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1', noCacheInvalidation: true });

    expect(harness.restoreContent).toHaveBeenCalledWith(PROD_SITE_ID, { contentId: 'content-1' });
    expect(harness.showRestored).toHaveBeenCalledTimes(1);
    expect(harness.site).not.toHaveBeenCalled();
    expect(harness.resolveInvalidation).not.toHaveBeenCalled();
  });

  it('reports a failed invalidation as a warning, keeping the restore a success', async () => {
    const harness = makeHarness();
    harness.resolveInvalidation.mockResolvedValueOnce(err(new Error('CloudFront unavailable')));

    await harness.command.execute({ contentId: 'content-1' });

    expect(harness.showRestored).toHaveBeenCalledTimes(1);
    expect(harness.showWarning).toHaveBeenCalledTimes(1);
    expect(harness.showWarning).toHaveBeenCalledWith('Cache invalidation failed: CloudFront unavailable');
  });

  it("propagates the server's error untouched, prints no identity, and invalidates nothing", async () => {
    const harness = makeHarness();
    const serverError = new WaldeValidationError('Content not found', { statusCode: 404 });
    harness.restoreContent.mockRejectedValueOnce(serverError);

    const error = await rejectionOf(harness.command.execute({ contentId: 'content-1', siteId: 'site-explicit' }));

    expect(error).toBe(serverError);
    expect(harness.showRestored).not.toHaveBeenCalled();
    expect(harness.site).not.toHaveBeenCalled();
    expect(harness.resolveInvalidation).not.toHaveBeenCalled();
  });
});
