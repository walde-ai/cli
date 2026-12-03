import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Command } from 'commander';
import { MakeWaldeAdmin, WaldeValidationError, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, ProjectWorkspaceConfig, Result, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';

import { createContentCommand, ContentCommandGroupDependencies } from '@/cli/infra/commands/content';
import type { ContentListDependencies } from '@/cli/infra/commands/content/list';
import type { ContentPushDependencies } from '@/cli/infra/commands/content/push';
import type { ContentPublishDependencies } from '@/cli/infra/commands/content/publish';
import type { ContentPushCustomDependencies } from '@/cli/infra/commands/content/push-custom';
import { Config } from '@/cli/domain/entities/Config';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IProjectRepository } from '@/cli/domain/ports/out/project-repository';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';

/**
 * The commander wiring of `walde content delete` and `walde content
 * restore`: the required `<contentId>` argument, the `--site-id`,
 * `--target`, and `--no-cache-invalidation` options, the site resolution
 * through the workspace `walde.json` and the project stages, and the
 * failure path — the server's error printed by the command runtime, with
 * exit code 1 and no cache invalidation.
 */

// The workspace lookup is stubbed at the SDK adapter the handlers construct,
// so the resolution runs against a fixed `walde.json` instead of the file
// system the test runs from.
const { findWorkspace } = vi.hoisted(() => ({ findWorkspace: vi.fn() }));

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
  FileWorkspaceConfigRepo: class {
    findWorkspace = findWorkspace;
  },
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

/** What the SDK's content repository answers a restore with. */
const RESTORED_FROM_SDK = {
  id: 'content-1',
  siteId: PROD_SITE_ID,
  name: 'Home page',
  key: 'home/main',
  state: 'PUBLISHED',
  formatId: 'native:post:v01',
};

/** What the SDK's cache-invalidation future settles with. */
type InvalidationOutcome = Result<{ invalidationId: string }, Error>;

function makeGroup() {
  const deleteContent = vi.fn<(siteId: string, params: { contentId: string }) => Promise<void>>();
  deleteContent.mockResolvedValue(undefined);
  const restoreContent = vi.fn<(siteId: string, params: { contentId: string }) => Promise<typeof RESTORED_FROM_SDK>>();
  restoreContent.mockResolvedValue(RESTORED_FROM_SDK);
  const resolveInvalidation = vi.fn<() => Promise<InvalidationOutcome>>();
  resolveInvalidation.mockResolvedValue(ok({ invalidationId: 'invalidation-1' }));
  const site = vi.fn(() => ({ invalidateCache: () => ({ resolve: resolveInvalidation }) }));
  const showDeleted = vi.fn();
  const showRestored = vi.fn();
  const showWarning = vi.fn();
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

  vi.mocked(MakeWaldeAdmin).mockReturnValue({
    contentRepo: { delete: deleteContent, restore: restoreContent },
    site,
  } as unknown as WaldeAdmin);
  findWorkspace.mockResolvedValue({ projectId: PROJECT_ID } as ProjectWorkspaceConfig);

  // The sibling subcommands are never run here; their dependencies stay empty.
  const stateDeps = {
    credentialsProvider: {} as CredentialsProvider,
    configLoader: { execute: loadConfig } as unknown as ILoadConfig,
    presenter: { showDeleted, showRestored, showWarning } as unknown as IContentPresenter,
    projectRepository: { get: getProject } as unknown as IProjectRepository,
  };
  const groupDeps: ContentCommandGroupDependencies = {
    list: {} as ContentListDependencies,
    push: {} as ContentPushDependencies,
    publish: {} as ContentPublishDependencies,
    pushCustom: {} as ContentPushCustomDependencies,
    delete: stateDeps,
    restore: stateDeps,
  };

  return {
    group: createContentCommand(groupDeps),
    deleteContent,
    restoreContent,
    site,
    resolveInvalidation,
    showDeleted,
    showRestored,
    showWarning,
    getProject,
  };
}

function subcommand(group: Command, name: string): Command {
  const found = group.commands.find((command) => command.name() === name);
  if (!found) {
    throw new Error(`no '${name}' command registered under content`);
  }
  return found;
}

/** Parses user arguments (from the subcommand on) against the content group, surfacing commander's exit as a rejection. */
async function parseGroup(group: Command, userArgs: string[]): Promise<void> {
  group.exitOverride();
  for (const command of group.commands) {
    command.exitOverride();
  }
  await group.parseAsync(userArgs, { from: 'user' });
}

/** Captures what commander writes to stderr for a parse, instead of the real stream. */
function captureStderr(group: Command): ReturnType<typeof vi.fn> {
  const writeErr = vi.fn();
  for (const command of [group, ...group.commands]) {
    command.configureOutput({ writeOut: () => undefined, writeErr });
  }
  return writeErr;
}

describe('walde content delete / restore (commander wiring)', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers delete and restore with the required <contentId> and the --site-id/--target/--no-cache-invalidation options', () => {
    const { group } = makeGroup();

    for (const name of ['delete', 'restore']) {
      const command = subcommand(group, name);
      expect(command.registeredArguments.map((argument) => [argument.name(), argument.required])).toEqual([['contentId', true]]);
      expect(command.options.map((option) => option.long)).toEqual(['--site-id', '--target', '--no-cache-invalidation', '--stage']);
    }
  });

  it('a missing content id never reaches the action: commander exits 1', async () => {
    for (const name of ['delete', 'restore']) {
      const { group, deleteContent, restoreContent } = makeGroup();
      const writeErr = captureStderr(group);

      await expect(parseGroup(group, [name])).rejects.toMatchObject({
        code: 'commander.missingArgument',
        exitCode: 1,
      });

      expect(writeErr).toHaveBeenCalledWith("error: missing required argument 'contentId'\n");
      expect(deleteContent).not.toHaveBeenCalled();
      expect(restoreContent).not.toHaveBeenCalled();
    }
  });

  it('delete resolves the workspace project stage, soft-deletes on it, and invalidates that site', async () => {
    const { group, deleteContent, showDeleted, getProject, site, resolveInvalidation } = makeGroup();

    await parseGroup(group, ['delete', 'content-1', '--target', 'staging']);

    expect(findWorkspace).toHaveBeenCalledTimes(1);
    expect(getProject).toHaveBeenCalledWith(PROJECT_ID);
    expect(deleteContent).toHaveBeenCalledWith(STAGING_SITE_ID, { contentId: 'content-1' });
    expect(showDeleted).toHaveBeenCalledWith('content-1');
    expect(site).toHaveBeenCalledWith({ id: STAGING_SITE_ID });
    expect(resolveInvalidation).toHaveBeenCalledTimes(1);
  });

  it('restore resolves the workspace project stage, restores on it, shows the identity, and invalidates that site', async () => {
    const { group, restoreContent, showRestored, getProject, site, resolveInvalidation } = makeGroup();

    await parseGroup(group, ['restore', 'content-1']);

    expect(findWorkspace).toHaveBeenCalledTimes(1);
    expect(getProject).toHaveBeenCalledWith(PROJECT_ID);
    expect(restoreContent).toHaveBeenCalledWith(PROD_SITE_ID, { contentId: 'content-1' });
    expect(showRestored).toHaveBeenCalledWith({
      id: 'content-1',
      name: 'Home page',
      key: 'home/main',
      state: 'PUBLISHED',
    });
    expect(site).toHaveBeenCalledWith({ id: PROD_SITE_ID });
    expect(resolveInvalidation).toHaveBeenCalledTimes(1);
  });

  it('--no-cache-invalidation reaches both commands: the operation runs, the cache is left alone', async () => {
    for (const name of ['delete', 'restore']) {
      const { group, deleteContent, restoreContent, site, resolveInvalidation } = makeGroup();

      await parseGroup(group, [name, 'content-1', '--no-cache-invalidation']);

      expect(deleteContent.mock.calls.length + restoreContent.mock.calls.length).toBe(1);
      expect(site).not.toHaveBeenCalled();
      expect(resolveInvalidation).not.toHaveBeenCalled();
    }
  });

  it("--site-id skips the workspace: delete hits the given site directly", async () => {
    const { group, deleteContent, getProject } = makeGroup();

    await parseGroup(group, ['delete', 'content-1', '--site-id', 'site-explicit']);

    expect(findWorkspace).not.toHaveBeenCalled();
    expect(getProject).not.toHaveBeenCalled();
    expect(deleteContent).toHaveBeenCalledWith('site-explicit', { contentId: 'content-1' });
  });

  it("prints the server's error, exits 1, and invalidates nothing when the id is unknown", async () => {
    const { group, deleteContent, showDeleted, showWarning, site, resolveInvalidation } = makeGroup();
    deleteContent.mockRejectedValueOnce(new WaldeValidationError('Content not found', { statusCode: 404 }));
    const errorOutput = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);

    await parseGroup(group, ['delete', 'content-unknown', '--site-id', 'site-explicit']);

    expect(errorOutput).toHaveBeenCalledWith(expect.stringContaining('✗ Error: Content not found'));
    expect(errorOutput).toHaveBeenCalledWith(expect.stringContaining('"statusCode": 404'));
    expect(exit).toHaveBeenCalledWith(1);
    expect(showDeleted).not.toHaveBeenCalled();
    expect(site).not.toHaveBeenCalled();
    expect(resolveInvalidation).not.toHaveBeenCalled();
    expect(showWarning).not.toHaveBeenCalled();
  });
});
