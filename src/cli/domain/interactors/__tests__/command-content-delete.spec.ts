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

import { CommandContentDelete } from '@/cli/domain/interactors/command-content-delete';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IProjectRepository } from '@/cli/domain/ports/out/project-repository';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';

/**
 * `walde content delete <contentId>`: the interactor resolves the site the
 * way the publish command does (`--site-id`, else the workspace project's
 * stage), soft-deletes through the SDK's content repository, confirms with
 * the id, and — like publish — invalidates the site's cache afterwards
 * unless `--no-cache-invalidation` is set. The repository's rejection — the
 * server's error for an unknown id — propagates untouched, so the command
 * runtime prints it and exits non-zero, and nothing is invalidated.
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

function makeHarness() {
  const deleteContent = vi.fn<(siteId: string, params: { contentId: string }) => Promise<void>>();
  deleteContent.mockResolvedValue(undefined);
  const resolveInvalidation = vi.fn<() => Promise<InvalidationOutcome>>();
  resolveInvalidation.mockResolvedValue(ok({ invalidationId: 'invalidation-1' }));
  const site = vi.fn(() => ({ invalidateCache: () => ({ resolve: resolveInvalidation }) }));
  const showDeleted = vi.fn<(contentId: string) => void>();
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

  vi.mocked(MakeWaldeAdmin).mockReturnValue({ contentRepo: { delete: deleteContent }, site } as unknown as WaldeAdmin);

  const command = new CommandContentDelete(
    {} as CredentialsProvider,
    { showDeleted, showWarning } as unknown as IContentPresenter,
    { findWorkspace } as unknown as WorkspaceConfigRepo,
    new ResolveTarget({ get: getProject } as unknown as IProjectRepository),
    { execute: loadConfig } as unknown as ILoadConfig
  );

  return { command, deleteContent, site, resolveInvalidation, showDeleted, showWarning, findWorkspace, getProject, loadConfig };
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

describe('CommandContentDelete', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
  });

  it('rejects a blank content id before touching the workspace or the SDK', async () => {
    const harness = makeHarness();

    const error = await rejectionOf(harness.command.execute({ contentId: '   ' }));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/Content ID is required/);
    expect(harness.findWorkspace).not.toHaveBeenCalled();
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
    expect(harness.deleteContent).not.toHaveBeenCalled();
  });

  it("soft-deletes on the workspace project's prod stage when no --site-id is given", async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: ' content-1 ' });

    expect(harness.findWorkspace).toHaveBeenCalledTimes(1);
    expect(harness.getProject).toHaveBeenCalledWith(PROJECT_ID);
    expect(vi.mocked(MakeWaldeAdmin)).toHaveBeenCalledWith(expect.objectContaining({ endpoint: SETTINGS.endpoint }));
    expect(harness.deleteContent).toHaveBeenCalledTimes(1);
    expect(harness.deleteContent).toHaveBeenCalledWith(PROD_SITE_ID, { contentId: 'content-1' });
  });

  it('--target resolves the named stage of the workspace project', async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1', target: 'staging' });

    expect(harness.deleteContent).toHaveBeenCalledWith(STAGING_SITE_ID, { contentId: 'content-1' });
  });

  it('--site-id bypasses the workspace and the project lookup', async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1', siteId: 'site-explicit' });

    expect(harness.findWorkspace).not.toHaveBeenCalled();
    expect(harness.getProject).not.toHaveBeenCalled();
    expect(harness.deleteContent).toHaveBeenCalledWith('site-explicit', { contentId: 'content-1' });
  });

  it('refuses without a workspace and without --site-id, like the publish command does', async () => {
    const harness = makeHarness();
    harness.findWorkspace.mockResolvedValue(null);

    const error = await rejectionOf(harness.command.execute({ contentId: 'content-1' }));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/No workspace detected and no --site-id provided/);
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
  });

  it('confirms the deletion with the trimmed id', async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1' });

    expect(harness.showDeleted).toHaveBeenCalledTimes(1);
    expect(harness.showDeleted).toHaveBeenCalledWith('content-1');
  });

  it("invalidates the deleted site's cache after the confirmation, like publish does", async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1', target: 'staging' });

    expect(harness.site).toHaveBeenCalledWith({ id: STAGING_SITE_ID });
    expect(harness.resolveInvalidation).toHaveBeenCalledTimes(1);
    expect(harness.showDeleted.mock.invocationCallOrder[0]).toBeLessThan(harness.resolveInvalidation.mock.invocationCallOrder[0]);
    expect(harness.showWarning).not.toHaveBeenCalled();
  });

  it('--no-cache-invalidation skips the invalidation but still confirms the deletion', async () => {
    const harness = makeHarness();

    await harness.command.execute({ contentId: 'content-1', noCacheInvalidation: true });

    expect(harness.deleteContent).toHaveBeenCalledWith(PROD_SITE_ID, { contentId: 'content-1' });
    expect(harness.showDeleted).toHaveBeenCalledWith('content-1');
    expect(harness.site).not.toHaveBeenCalled();
    expect(harness.resolveInvalidation).not.toHaveBeenCalled();
  });

  it('reports a failed invalidation as a warning, keeping the deletion a success', async () => {
    const harness = makeHarness();
    harness.resolveInvalidation.mockResolvedValueOnce(err(new Error('CloudFront unavailable')));

    await harness.command.execute({ contentId: 'content-1' });

    expect(harness.showDeleted).toHaveBeenCalledWith('content-1');
    expect(harness.showWarning).toHaveBeenCalledTimes(1);
    expect(harness.showWarning).toHaveBeenCalledWith('Cache invalidation failed: CloudFront unavailable');
  });

  it("propagates the server's error untouched, prints no confirmation, and invalidates nothing", async () => {
    const harness = makeHarness();
    const serverError = new WaldeValidationError('Content not found', { statusCode: 404 });
    harness.deleteContent.mockRejectedValueOnce(serverError);

    const error = await rejectionOf(harness.command.execute({ contentId: 'content-1', siteId: 'site-explicit' }));

    expect(error).toBe(serverError);
    expect(harness.showDeleted).not.toHaveBeenCalled();
    expect(harness.site).not.toHaveBeenCalled();
    expect(harness.resolveInvalidation).not.toHaveBeenCalled();
  });
});
