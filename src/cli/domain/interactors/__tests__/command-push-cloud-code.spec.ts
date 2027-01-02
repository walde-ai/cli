import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EMPTY_CLOUD_DEPLOY_CHANGES, MakeWaldeAdmin, UNCONFIRMED_DEPLOY_WARNING, WaldeCloudDeployError, err, ok } from '@walde.ai/sdk';
import type { CloudApiDeployResult, CredentialsProvider, ProjectWorkspaceConfig, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';

import { CommandCloudApiPush } from '@/cli/domain/interactors/command-cloud-api-push';
import { CommandCloudPush } from '@/cli/domain/interactors/command-cloud-push';
import { CommandPush, missingUiOutputMessage } from '@/cli/domain/interactors/command-push';
import { PushPresenterV1 } from '@/cli/infra/presenters/push-presenter-v1';
import { Config } from '@/cli/domain/entities/Config';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import type { UnconfiguredRequiredEntry, UndeclaredEnvironmentRead } from '@walde.ai/sdk';
import { ICloudDependencyInstaller } from '@/cli/domain/ports/out/cloud-dependency-installer';
import type { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';

/**
 * `walde push` installs cloud deps, runs `Type-checking cloud code...` when
 * `dev/cloud/package.json` exists, builds the UI, pushes the cloud code when
 * `dev/cloud/src/tasks`, `dev/cloud/src/apis`, `dev/cloud/src/stores` or
 * `dev/cloud/src/user-pools` exists (waiting for its deploy's outcome), then
 * pushes the UI and invalidates the cache. `walde cloud push` pushes every task, store and user pool under
 * `dev/cloud/src`, and `walde cloud api push` delegates to `CommandCloudPush`;
 * both run the same type-check step right after installing cloud dependencies.
 */

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const SITE_ID = 'site-prod';
const PROJECT_ID = 'proj-1';

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

const DEPLOY_ID = 'site-prod-deploy-1797374640113';
/** A completed deploy that changed nothing: the base of every push result. */
const COMPLETED = { deployId: DEPLOY_ID, deployState: 'completed' as const, changes: EMPTY_CLOUD_DEPLOY_CHANGES, publishedTaskVersions: [], keptTaskVersions: [], publishedWorkflows: [], containerWarnings: [] as readonly string[], workflowTriggerSummary: [] };
const COMPLETED_LINE = `Cloud code deploy ${DEPLOY_ID} completed: no resource changes`;

type DirectoriesParams = { tasks: readonly string[]; stores: string; userPools: string };

let tempDir: string;

function makeProject(
  dirs: Record<string, boolean>,
  files: Record<string, string> = {},
): { root: string; dir(relativePath: string): string } {
  for (const [relativePath, create] of Object.entries(dirs)) {
    if (create) {
      fs.mkdirSync(path.join(tempDir, relativePath), { recursive: true });
    }
  }
  for (const [relativePath, content] of Object.entries(files)) {
    const full = path.join(tempDir, relativePath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return { root: tempDir, dir: (relativePath: string): string => path.join(tempDir, relativePath) };
}

function makeHarness() {
  const steps: string[] = [];
  const infos: string[] = [];
  const warnings: string[] = [];
  const directories = vi.fn<(params: DirectoriesParams) => unknown>();
  const push = vi.fn(() => ({
    resolve: async () => ok<CloudApiDeployResult>({
      ...COMPLETED,
      created: [],
      updated: [],
      deleted: [],
      warnings: [],
      unconfiguredRequired: [], unconfiguredRequiredEntries: [],
      undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [],
      authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] },
    }),
  }));
  const uploadUi = vi.fn(() => ({ resolve: async () => ok({ uploaded: 1 } as unknown) }));
  directories.mockImplementation(() => ({ push }));
  const site = vi.fn(() => ({
    cloud: () => ({ tasks: () => ({ directories }) }),
    uploadUiFromFolder: uploadUi,
    invalidateCache: () => ({ resolve: async () => ok({ invalidationId: 'inv-1' } as unknown) }),
  }));

  vi.mocked(MakeWaldeAdmin).mockReturnValue({ site } as unknown as WaldeAdmin);

  const presenter: IPushPresenter = {
    startStep: (label: string): void => {
      steps.push(label);
    },
    completeStep: (): void => {},
    presentStepInfo: (info: string): void => {
      infos.push(info);
    },
    presentStepWarning: (warning: string): void => {
      warnings.push(warning);
    },
    failStep: (): void => {},
    presentError: (): void => {},
  };
  const install = vi.fn<ICloudDependencyInstaller['install']>();
  install.mockResolvedValue(undefined);
  const typeCheck = vi.fn<ICloudTypeChecker['check']>(async () => ({ passed: true, output: '' }));
  const typeChecker: ICloudTypeChecker = { check: typeCheck, watch: vi.fn() };
  const loadConfig = vi.fn<ILoadConfig['execute']>();
  loadConfig.mockResolvedValue(new Config(SETTINGS));

  const workspaceConfig = { projectId: PROJECT_ID, ui: { workingDirectory: './dev/ui', distFolder: 'dist', buildCommand: null } } as unknown as ProjectWorkspaceConfig;

  return {
    steps,
    infos,
    warnings,
    directories,
    push,
    uploadUi,
    install,
    typeCheck,
    commandPush: new CommandPush(
      { execute: async () => ({ siteId: SITE_ID }) } as never,
      presenter,
      {} as CredentialsProvider,
      { execute: loadConfig } as unknown as ILoadConfig,
      { install } as unknown as ICloudDependencyInstaller,
      typeChecker,
    ),
    commandCloudPush: new CommandCloudPush(
      { execute: async () => ({ siteId: SITE_ID }) } as never,
      presenter,
      {} as CredentialsProvider,
      { execute: loadConfig } as unknown as ILoadConfig,
      { install } as unknown as ICloudDependencyInstaller,
      typeChecker,
    ),
    commandCloudApiPush: new CommandCloudApiPush(
      { execute: async () => ({ siteId: SITE_ID }) } as never,
      presenter,
      {} as CredentialsProvider,
      { execute: loadConfig } as unknown as ILoadConfig,
      { install } as unknown as ICloudDependencyInstaller,
      typeChecker,
    ),
    workspaceConfig,
  };
}

describe('CommandPush cloud code step', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-push-'));
    // The UI build output the push uploads; its absence is covered below.
    fs.mkdirSync(path.join(tempDir, 'dev/ui/dist'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'dev/ui/dist/index.html'), 'page');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('runs Type-checking cloud code right after Installing cloud dependencies, then the cloud code, then the UI', async () => {
    const project = makeProject(
      { 'dev/cloud/src/apis': true, 'dev/cloud/src/stores': true },
      { 'dev/cloud/package.json': '{}' },
    );
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.steps).toEqual([
      'Installing cloud dependencies...',
      'Syncing user pool registries...',
      'Type-checking cloud code...',
      'Pushing cloud code...',
      'Pushing UI...',
      'Invalidating cache...',
    ]);
    expect(harness.typeCheck).toHaveBeenCalledWith({
      workspaceRoot: project.root,
      cloudDirectory: project.dir('dev/cloud'),
    });
  });

  it.each(['walde push', 'walde cloud push'])('%s writes the registry of the case categories before the type check that reads it', async (command) => {
    const project = makeProject({}, {
      'dev/cloud/package.json': '{}',
      'dev/cloud/src/cases/categories.ts': "import { WaldeCaseCategories } from '@walde.ai/sdk';\nexport class OrderCategories extends WaldeCaseCategories {\n  readonly paths = ['orders'] as const;\n}\n",
    });
    const harness = makeHarness();
    const registries: string[] = [];
    harness.typeCheck.mockImplementationOnce(async () => {
      registries.push(fs.readFileSync(project.dir('dev/cloud/src/walde-case-categories-registry.ts'), 'utf8'));
      return { passed: true, output: '' };
    });

    await (command === 'walde push'
      ? harness.commandPush.execute(harness.workspaceConfig, project.root, {})
      : harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {}));

    expect(registries).toEqual([expect.stringContaining("import type * as categories from './cases/categories';")]);
  });

  it('pushes nothing when Type-checking cloud code fails', async () => {
    const project = makeProject(
      { 'dev/cloud/src/apis': true },
      { 'dev/cloud/package.json': '{}' },
    );
    const harness = makeHarness();
    harness.typeCheck.mockResolvedValueOnce({
      passed: false,
      output: 'dev/cloud/src/apis/remove-lead.ts(18,9): error TS2684: missing permission',
    });

    await expect(harness.commandPush.execute(harness.workspaceConfig, project.root, {}))
      .rejects.toThrow('The cloud code does not type-check, so nothing was deployed.');

    expect(harness.steps).toEqual(['Installing cloud dependencies...', 'Syncing user pool registries...', 'Type-checking cloud code...']);
    expect(harness.uploadUi).not.toHaveBeenCalled();
    expect(harness.directories).not.toHaveBeenCalled();
  });

  it('pushes nothing when the legacy scan finds removed store access', async () => {
    const project = makeProject(
      { 'dev/cloud/src/stores': true },
      {
        'dev/cloud/package.json': '{}',
        'dev/cloud/src/stores/leads.ts': 'export class LeadsStore extends WaldeStore {\n  static readonly read = WaldeStore.OPEN;\n}\n',
      },
    );
    const harness = makeHarness();

    await expect(harness.commandPush.execute(harness.workspaceConfig, project.root, {}))
      .rejects.toThrow('dev/cloud/src/stores/leads.ts:2:');

    expect(harness.steps).toEqual(['Installing cloud dependencies...', 'Syncing user pool registries...', 'Type-checking cloud code...']);
    expect(harness.typeCheck).not.toHaveBeenCalled();
    expect(harness.uploadUi).not.toHaveBeenCalled();
    expect(harness.directories).not.toHaveBeenCalled();
  });

  it('pushes the cloud code before the UI, labelled Pushing cloud code, with tasks/, apis/, stores/ and user-pools/', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true, 'dev/cloud/src/stores': true });
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.steps).toEqual(['Pushing cloud code...', 'Pushing UI...', 'Invalidating cache...']);
    expect(harness.directories).toHaveBeenCalledTimes(1);
    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('dev/cloud/src/tasks'), project.dir('dev/cloud/src/apis')],
      stores: project.dir('dev/cloud/src/stores'),
      userPools: project.dir('dev/cloud/src/user-pools'),
    });
  });

  it('pushes the cloud code for a project of stores alone or user pools alone', async () => {
    const project = makeProject({ 'dev/cloud/src/stores': true });
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.steps).toEqual(['Pushing cloud code...', 'Pushing UI...', 'Invalidating cache...']);
    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('dev/cloud/src/tasks'), project.dir('dev/cloud/src/apis')],
      stores: project.dir('dev/cloud/src/stores'),
      userPools: project.dir('dev/cloud/src/user-pools'),
    });

    const poolsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-push-pools-'));
    try {
      fs.mkdirSync(path.join(poolsDir, 'dev/cloud/src/user-pools'), { recursive: true });
      fs.mkdirSync(path.join(poolsDir, 'dev/ui/dist'), { recursive: true });
      fs.writeFileSync(path.join(poolsDir, 'dev/ui/dist/index.html'), 'page');
      const poolsHarness = makeHarness();
      await poolsHarness.commandPush.execute(poolsHarness.workspaceConfig, poolsDir, {});
      expect(poolsHarness.directories).toHaveBeenCalledWith({
        tasks: [path.join(poolsDir, 'dev/cloud/src/tasks'), path.join(poolsDir, 'dev/cloud/src/apis')],
        stores: path.join(poolsDir, 'dev/cloud/src/stores'),
        userPools: path.join(poolsDir, 'dev/cloud/src/user-pools'),
      });
    } finally {
      fs.rmSync(poolsDir, { recursive: true, force: true });
    }
  });

  it('passes the stores and userPools directories when missing', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true });
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('dev/cloud/src/tasks'), project.dir('dev/cloud/src/apis')],
      stores: project.dir('dev/cloud/src/stores'),
      userPools: project.dir('dev/cloud/src/user-pools'),
    });
  });

  it.each(['tools', 'skills', 'connectors', 'agents', 'steps', 'workflows', 'cases', 'templates'])('pushes the cloud code for a project that has %s/ alone', async (directory) => {
    const project = makeProject({ [`dev/cloud/src/${directory}`]: true });
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.steps).toEqual(['Pushing cloud code...', 'Pushing UI...', 'Invalidating cache...']);
  });

  it('skips the step when none of tasks/, apis/, stores/ or user-pools/ exists', async () => {
    const project = makeProject({});
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.steps).toEqual(['Pushing UI...', 'Invalidating cache...']);
    expect(harness.directories).not.toHaveBeenCalled();
  });

  it('fails the push when the cloud code is refused, before the command reports success', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true });
    const harness = makeHarness();
    harness.directories.mockImplementation(() => ({
      push: () => ({ resolve: async () => err(new Error('Store file "leads.ts" breaks rule 1')) }),
    }));

    await expect(harness.commandPush.execute(harness.workspaceConfig, project.root, {}))
      .rejects.toThrow('Store file "leads.ts" breaks rule 1');
    expect(harness.steps[harness.steps.length - 1]).toBe('Pushing cloud code...');
    expect(harness.uploadUi).not.toHaveBeenCalled();
  });

  it('fails, and uploads no UI, when the platform refuses the deploy (#1747)', async () => {
    const project = makeProject({ 'dev/cloud/src/stores': true, 'dev/cloud/src/tasks': true });
    const harness = makeHarness();
    const refusal = new WaldeCloudDeployError(
      'The platform refused the cloud code deploy, so nothing in this push was applied. [store/protected-removal] Store "qa-guard" has termination protection enabled and cannot be removed by a push.',
      { outcome: 'refused', deployId: 'site-prod-deploy-1', stage: 'plan', reason: 'store/protected-removal', storeName: 'qa-guard' },
    );
    harness.push.mockReturnValueOnce({ resolve: async () => err(refusal) } as never);

    await expect(harness.commandPush.execute(harness.workspaceConfig, project.root, {})).rejects.toBe(refusal);

    expect(harness.steps).toEqual(['Pushing cloud code...']);
    expect(harness.uploadUi).not.toHaveBeenCalled();
  });

  it('succeeds with a warning, and uploads the UI, when the platform cannot report the deploy outcome', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({ resolve: async () => ok({ ...COMPLETED, deployState: 'unconfirmed' as const, created: [], updated: [], deleted: [], warnings: [UNCONFIRMED_DEPLOY_WARNING], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }) });

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.warnings).toEqual([UNCONFIRMED_DEPLOY_WARNING]);
    // No "completed" line for a deploy the platform did not confirm (#1784).
    expect(harness.infos).toEqual([]);
    expect(harness.uploadUi).toHaveBeenCalled();
  });

  it('prints the custom paths of a push between its triggers and its shared Lambdas (#2045)', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const customPaths = [{ apiName: 'stripe-webhook', urlPath: '/_walde/api/webhooks/stripe', auth: 'public' as const }];
    const triggerSummary = [{ taskName: 'sync-crm', triggerId: 'poll', kind: 'schedule', runsIn: 'lambda' as const, description: 'every 15 minutes' }];
    const sharedLambdas = [{ runtime: 'orders', kind: 'pooled' as const, lambdaName: 'site-1-5f1c9a2e', tasks: ['get-order'], permissions: ['store orders: read'], secrets: [] }];
    for (const run of ['push', 'cloud push'] as const) {
      const harness = makeHarness();
      harness.push.mockReturnValueOnce({ resolve: async () => ok({ ...COMPLETED, created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary, sharedLambdas, containerPools: [], customPaths, authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }) });

      if (run === 'push') {
        await harness.commandPush.execute(harness.workspaceConfig, project.root, {});
      } else {
        await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});
      }

      expect(harness.infos.slice(-3)).toEqual([
        expect.stringMatching(/^Triggers \(1\):/),
        'Custom paths (1):\n  stripe-webhook  /_walde/api/webhooks/stripe  public',
        expect.stringMatching(/^Shared Lambdas \(1\):/),
      ]);
    }
  });

  it('prints the shared Lambdas of a push', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const sharedLambdas = [{ runtime: 'orders', kind: 'pooled' as const, lambdaName: 'site-1-5f1c9a2e', tasks: ['get-order'], permissions: ['store orders: read'], secrets: [] }];
    for (const run of ['push', 'cloud push'] as const) {
      const harness = makeHarness();
      harness.push.mockReturnValueOnce({ resolve: async () => ok({ ...COMPLETED, created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas, containerPools: [], customPaths: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }) });

      if (run === 'push') {
        await harness.commandPush.execute(harness.workspaceConfig, project.root, {});
      } else {
        await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});
      }

      expect(harness.infos.at(-1)).toBe('Shared Lambdas (1):\n  orders  pooled  get-order  store orders: read');
    }
  });

  it('prints what a completed deploy changed under the cloud code step, before the UI steps (#1784)', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    for (const run of ['push', 'cloud push'] as const) {
      const harness = makeHarness();
      harness.push.mockReturnValueOnce({ resolve: async () => ok({
        ...COMPLETED,
        changes: { ...EMPTY_CLOUD_DEPLOY_CHANGES, tasksDeployed: 4, storesCreated: 1, fileStoresCreated: 1, feedsCreated: 1, authorizersUpdated: 1 },
        created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [],
        authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] },
      }) });

      if (run === 'push') {
        await harness.commandPush.execute(harness.workspaceConfig, project.root, {});
      } else {
        await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});
      }

      expect(harness.infos).toEqual([`Cloud code deploy ${DEPLOY_ID} completed: 4 tasks deployed · 1 store created · 1 file store created · 1 feed created`]);
    }
  });

  it('prints the new and the kept task versions after the deploy line, ten at most, and nothing for empty lists', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    for (const run of ['push', 'cloud push'] as const) {
      const harness = makeHarness();
      harness.push.mockReturnValueOnce({ resolve: async () => ok({
        ...COMPLETED,
        publishedTaskVersions: ['orders.accept@5', 'orders.summarize@2'],
        keptTaskVersions: Array.from({ length: 12 }, (_, index) => `orders.accept@${index + 1}`),
        created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [],
        authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] },
      }) });

      if (run === 'push') {
        await harness.commandPush.execute(harness.workspaceConfig, project.root, {});
      } else {
        await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});
      }

      expect(harness.infos).toEqual([
        `Cloud code deploy ${DEPLOY_ID} completed: no resource changes`,
        'New task versions: orders.accept@5, orders.summarize@2',
        'Kept for workflows and running cases: orders.accept@1, orders.accept@2, orders.accept@3, orders.accept@4, orders.accept@5, orders.accept@6, orders.accept@7, orders.accept@8, orders.accept@9, orders.accept@10 and 2 more',
      ]);
    }
  });

  it('prints the workflows a push published after the deploy line with its counts, then the task versions, and no line when it published none', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    for (const run of ['push', 'cloud push'] as const) {
      const harness = makeHarness();
      const deployed = {
        ...COMPLETED, created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [],
        authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] },
      };
      harness.push
        .mockReturnValueOnce({ resolve: async () => ok({
          ...deployed,
          changes: { ...EMPTY_CLOUD_DEPLOY_CHANGES, tasksDeployed: 4, workflowsPublished: 1, caseCategoriesAdded: 4 },
          publishedWorkflows: ['handle-customer-request@1'],
          publishedTaskVersions: ['classify@1'],
        }) })
        .mockReturnValueOnce({ resolve: async () => ok(deployed) });

      for (let push = 0; push < 2; push += 1) {
        if (run === 'push') {
          await harness.commandPush.execute(harness.workspaceConfig, project.root, {});
        } else {
          await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});
        }
      }

      expect(harness.infos).toEqual([
        `Cloud code deploy ${DEPLOY_ID} completed: 4 tasks deployed · 1 workflow published · 4 case categories added`,
        'Published handle-customer-request@1',
        'New task versions: classify@1',
        `Cloud code deploy ${DEPLOY_ID} completed: no resource changes`,
      ]);
    }
  });

  it('prints what the platform says about containers under the deploy line, in both commands', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    for (const run of ['push', 'cloud push'] as const) {
      const harness = makeHarness();
      harness.push.mockReturnValueOnce({ resolve: async () => ok({ ...COMPLETED, containerWarnings: ['This account can run 6 vCPU at the same time and this project can use 16.'], created: [], updated: [], deleted: [], warnings: ['another warning'], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }) });

      if (run === 'push') {
        await harness.commandPush.execute(harness.workspaceConfig, project.root, {});
      } else {
        await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});
      }

      expect(harness.warnings).toEqual(['Containers: this account can run 6 vCPU at the same time and this project can use 16.', 'another warning']);
    }
  });

  it('prints each warning returned by CloudApiDeployResult after Pushing cloud code completes', async () => {
    const project = makeProject({ 'dev/cloud/src/stores': true });
    const harness = makeHarness();
    const warning = "Store 'leads': part of schema 2026-12-05 cannot be checked by the platform. Edits from the hub, the CLI and the admin SDK skip those rules; your handlers still enforce them.";
    harness.push.mockReturnValueOnce({ resolve: async () => ok({ ...COMPLETED, created: [], updated: [], deleted: [], warnings: [warning], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }) });

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.warnings).toEqual([warning]);
  });

  it('prints the rendered auth summary after Pushing cloud code when user pools are declared, and prints nothing when none exist', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({
      resolve: async () => ok({
        ...COMPLETED,
        created: [],
        updated: [],
        deleted: [],
        warnings: [],
        unconfiguredRequired: [], unconfiguredRequiredEntries: [],
        undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [],
        authSummary: {
          defaultPool: 'users',
          public: [{ name: 'submit-contact-form', detail: '' }],
          authenticated: [{ name: 'get-my-cart', detail: '' }],
          restricted: [{ name: 'delete-comment', detail: 'groups: admin' }],
        },
      }),
    });

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.infos).toEqual([
      COMPLETED_LINE,
      [
        'Auth summary (users):',
        '  Public (1):        submit-contact-form',
        '  Authenticated (1): get-my-cart',
        '  Restricted (1):    delete-comment (groups: admin)',
      ].join('\n'),
    ]);

    const emptyHarness = makeHarness();
    await emptyHarness.commandPush.execute(emptyHarness.workspaceConfig, project.root, {});
    expect(emptyHarness.infos).toEqual([COMPLETED_LINE]);
  });

  it('pushes tasks/, apis/, stores/ and user-pools/ together when dev/cloud/src/tasks exists', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true, 'dev/cloud/src/stores': true });
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.steps).toEqual(['Pushing cloud code...', 'Pushing UI...', 'Invalidating cache...']);
    expect(harness.directories).toHaveBeenCalledTimes(1);
    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('dev/cloud/src/tasks'), project.dir('dev/cloud/src/apis')],
      stores: project.dir('dev/cloud/src/stores'),
      userPools: project.dir('dev/cloud/src/user-pools'),
    });
  });

  it.each(['walde push', 'walde cloud push'])('%s prints the reads a task does not declare while Pushing cloud code runs, before the deploy', async (command) => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const harness = makeHarness();
    harness.push.mockImplementationOnce(((options: { onUndeclaredReads?: (reads: readonly UndeclaredEnvironmentRead[]) => void }) => ({
      resolve: async () => {
        options.onUndeclaredReads?.([{ taskName: 'get-plan', kind: 'secret', name: 'API_TOKEN', computed: false, filePath: 'dev/cloud/src/lib/rates.ts', line: 14, sharedRuntime: false, runByWorkflow: false, runsAsJob: false }]);
        expect(harness.warnings).toHaveLength(1);
        return ok({ ...COMPLETED, created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } });
      },
    })) as never);

    if (command === 'walde push') {
      await harness.commandPush.execute(harness.workspaceConfig, project.root, {});
    } else {
      await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});
    }

    expect(harness.warnings).toHaveLength(1);
    expect(harness.warnings[0]).toContain('1 read of configuration that the reading task does not declare:\n    get-plan  secret  API_TOKEN  dev/cloud/src/lib/rates.ts:14\n');
  });

  // #1953: a required entry new in this push cannot hold a value before the
  // deploy declares it; the push says so before it deploys.
  it('prints the required entries new in this push while Pushing cloud code runs, before the deploy', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const harness = makeHarness();
    harness.push.mockImplementationOnce(((options: { onNewRequiredEntries?: (entries: readonly UnconfiguredRequiredEntry[]) => void }) => ({
      resolve: async () => {
        options.onNewRequiredEntries?.([{ name: 'ECB_REFERENCE_RATES_URL', kind: 'variable', usedBy: ['get-rates'] }]);
        expect(harness.warnings).toHaveLength(1);
        return ok({ ...COMPLETED, created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } });
      },
    })) as never);

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.warnings).toEqual([
      [
        'This push declares 1 required entry the site does not declare yet; unless an earlier deploy left a value, the tasks that need it answer "Task misconfigured" from the end of this deploy until it is set:',
        '  ECB_REFERENCE_RATES_URL  variable  get-rates',
        'Set each once the deploy has declared it (while it runs or after it) with: walde env set <name>',
      ].join('\n'),
    ]);
  });

  // #1942: the warning names the tasks each entry leaves unable to run.
  it('prints one warning listing the required entries without a value and the tasks that need them, after Pushing cloud code completes', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({
      resolve: async () => ok({
        ...COMPLETED, created: [], updated: [], deleted: [], warnings: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] },
        unconfiguredRequired: ['CRM_API_TOKEN', 'CRM_URL'],
        unconfiguredRequiredEntries: [
          { name: 'CRM_API_TOKEN', kind: 'secret' as const, usedBy: ['sync-crm', 'user-pool:customers'] },
          { name: 'CRM_URL', kind: 'variable' as const, usedBy: ['sync-crm'] },
        ],
      }),
    });

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.warnings).toEqual([
      [
        '2 required entries have no value; the tasks that need them answer "Task misconfigured" until they are set:',
        '  CRM_API_TOKEN  secret    sync-crm, user pool customers',
        '  CRM_URL        variable  sync-crm',
        'Set each with: walde env set <name>',
      ].join('\n'),
    ]);
  });
});

describe('CommandCloudApiPush directories and type-checking', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-cloud-api-push-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('runs Type-checking cloud code between install and push when the cloud package exists', async () => {
    const project = makeProject(
      { 'dev/cloud/src/apis': true, 'dev/cloud/src/stores': true },
      { 'dev/cloud/package.json': '{}' },
    );
    const harness = makeHarness();

    await harness.commandCloudApiPush.executeResolved(harness.workspaceConfig, project.root, {});

    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('dev/cloud/src/tasks'), project.dir('dev/cloud/src/apis')],
      stores: project.dir('dev/cloud/src/stores'),
      userPools: project.dir('dev/cloud/src/user-pools'),
    });
    expect(harness.steps).toEqual([
      'Installing cloud dependencies...',
      'Syncing user pool registries...',
      'Syncing file store registries...',
      'Syncing feed registries...',
      'Type-checking cloud code...',
      'Pushing cloud APIs...',
    ]);
    expect(harness.install).toHaveBeenCalledWith({ cloudDirectory: project.dir('dev/cloud/src/apis') });
    expect(harness.typeCheck).toHaveBeenCalledWith({
      workspaceRoot: project.root,
      cloudDirectory: project.dir('dev/cloud'),
    });
  });

  it('uploads nothing when Type-checking cloud code fails in walde cloud api push', async () => {
    const project = makeProject(
      { 'dev/cloud/src/apis': true },
      { 'dev/cloud/package.json': '{}' },
    );
    const harness = makeHarness();
    harness.typeCheck.mockResolvedValueOnce({
      passed: false,
      output: 'dev/cloud/src/apis/bad.ts(3,1): error TS2684: missing permission',
    });

    await expect(harness.commandCloudApiPush.executeResolved(harness.workspaceConfig, project.root, {}))
      .rejects.toThrow('The cloud code does not type-check, so nothing was deployed.');
    expect(harness.steps).toEqual(['Installing cloud dependencies...', 'Syncing user pool registries...', 'Syncing file store registries...', 'Syncing feed registries...', 'Type-checking cloud code...']);
    expect(harness.directories).not.toHaveBeenCalled();
  });

  it('moves all three directories with --path: stores and user-pools follow the APIs directory', async () => {
    const project = makeProject({ 'my-cloud/apis': true, 'my-cloud/stores': true });
    const harness = makeHarness();

    await harness.commandCloudApiPush.executeResolved(harness.workspaceConfig, project.root, { path: 'my-cloud/apis' });

    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('my-cloud/apis')],
      stores: project.dir('my-cloud/stores'),
      userPools: project.dir('my-cloud/user-pools'),
    });
  });

  it('still refuses an APIs path that does not exist', async () => {
    const project = makeProject({});
    const harness = makeHarness();

    await expect(
      harness.commandCloudApiPush.executeResolved(harness.workspaceConfig, project.root, { path: 'nowhere/apis' }),
    ).rejects.toThrow();
    expect(harness.directories).not.toHaveBeenCalled();
  });

  it('prints warnings from CloudApiDeployResult after pushing cloud APIs', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true, 'dev/cloud/src/stores': true });
    const harness = makeHarness();
    const warning = "Store 'leads': part of schema 2026-12-05 cannot be checked by the platform.";
    harness.push.mockReturnValueOnce({ resolve: async () => ok({ ...COMPLETED, created: [], updated: [], deleted: [], warnings: [warning], unconfiguredRequired: [], unconfiguredRequiredEntries: [], undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }) });

    await harness.commandCloudApiPush.executeResolved(harness.workspaceConfig, project.root, {});

    expect(harness.warnings).toEqual([warning]);
  });

  it('prints the rendered auth summary after Pushing cloud APIs when user pools are declared', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({
      resolve: async () => ok({
        ...COMPLETED,
        created: [],
        updated: [],
        deleted: [],
        warnings: [],
        unconfiguredRequired: [], unconfiguredRequiredEntries: [],
        undeclaredReads: [], triggerSummary: [], sharedLambdas: [], containerPools: [], customPaths: [],
        authSummary: {
          defaultPool: 'users',
          public: [],
          authenticated: [{ name: 'get-catalog', detail: 'optional' }],
          restricted: [],
        },
      }),
    });

    await harness.commandCloudApiPush.executeResolved(harness.workspaceConfig, project.root, {});

    expect(harness.infos).toEqual([
      COMPLETED_LINE,
      ['Auth summary (users):', '  Authenticated (1): get-catalog (optional)'].join('\n'),
    ]);
  });
  it('CommandCloudPush scans tasks/, apis/, stores/ and user-pools/ under dev/cloud/src by default, type-checking first', async () => {
    const project = makeProject(
      { 'dev/cloud/src/tasks': true, 'dev/cloud/src/stores': true },
      { 'dev/cloud/package.json': '{}' },
    );
    const harness = makeHarness();

    await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});

    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('dev/cloud/src/tasks'), project.dir('dev/cloud/src/apis')],
      stores: project.dir('dev/cloud/src/stores'),
      userPools: project.dir('dev/cloud/src/user-pools'),
    });
    expect(harness.steps).toEqual([
      'Installing cloud dependencies...',
      'Syncing user pool registries...',
      'Syncing file store registries...',
      'Syncing feed registries...',
      'Type-checking cloud code...',
      'Pushing cloud code...',
    ]);
    expect(harness.install).toHaveBeenCalledWith({ cloudDirectory: project.dir('dev/cloud/src') });
    expect(harness.typeCheck).toHaveBeenCalledWith({
      workspaceRoot: project.root,
      cloudDirectory: project.dir('dev/cloud'),
    });
  });
});

describe('CommandPush missing UI build output', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-push-no-dist-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('names the missing ui.buildCommand instead of a bare ENOENT, and uploads nothing', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const harness = makeHarness();

    await expect(harness.commandPush.execute(harness.workspaceConfig, project.root, {}))
      .rejects.toThrow(missingUiOutputMessage(path.join('dev', 'ui', 'dist'), null));
    expect(harness.uploadUi).not.toHaveBeenCalled();
    expect(harness.directories).not.toHaveBeenCalled();
    // The check runs before the cloud push, so nothing deploys either.
    expect(harness.steps).not.toContain('Pushing cloud code...');
    expect(harness.steps).not.toContain('Pushing UI...');
  });

  it('tells the user to set ui.buildCommand when walde.json has none', () => {
    const message = missingUiOutputMessage('dev/ui/dist', null);
    expect(message).toContain('dev/ui/dist');
    expect(message).toContain('"ui.buildCommand"');
    expect(message).toContain('npm install && npm run build');
  });

  it('points at the working directory and dist folder when a build command ran but wrote elsewhere', () => {
    const message = missingUiOutputMessage('dev/ui/dist', 'npm run build');
    expect(message).toContain('"npm run build" did not produce dev/ui/dist');
    expect(message).toContain('"ui.distFolder"');
  });
});

describe('PushPresenterV1 under a failed cloud code step (#1784)', () => {
  function failedStepOutput(error: Error): string {
    const written: string[] = [];
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    });
    try {
      const presenter = new PushPresenterV1();
      presenter.startStep('Pushing cloud code...');
      presenter.failStep(error);
    } finally {
      spy.mockRestore();
    }
    return written.join('');
  }

  it('points at walde cloud deploy status with the id of a refused, failed or unconfirmed deploy', () => {
    for (const outcome of ['refused', 'failed', 'unknown'] as const) {
      const output = failedStepOutput(new WaldeCloudDeployError('The platform refused the cloud code deploy.', {
        outcome, deployId: 'site-prod-deploy-1797374461832',
      }));
      expect(output).toContain('✗ Pushing cloud code...');
      expect(output.endsWith('\n  Read this deploy again with: walde cloud deploy status site-prod-deploy-1797374461832\n')).toBe(true);
    }
  });

  it('prints no pointer under any other failure', () => {
    expect(failedStepOutput(new Error('boom'))).not.toContain('walde cloud deploy status');
  });
});

/**
 * The trigger summary of a push (spec
 * `issues/2026-12-15-scheduled-event-triggers`, part 2): one row per trigger,
 * printed after the auth summaries and only when the project declares one.
 */
describe('the trigger summary of walde push and walde cloud push', () => {
  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-push-trigger-summary-'));
    // The UI build output the push uploads after the cloud code; its absence is covered above.
    fs.mkdirSync(path.join(tempDir, 'dev/ui/dist'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'dev/ui/dist/index.html'), 'page');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  const TRIGGERS = [
    { taskName: 'daily-lead-digest', triggerId: 'nightly', kind: 'schedule', runsIn: 'lambda' as const, description: 'every day at 08:00 Europe/Rome' },
    { taskName: 'sync-crm', triggerId: 'poll', kind: 'schedule', runsIn: 'lambda' as const, description: 'every 15 minutes' },
  ];
  const deployedWith = (triggerSummary: unknown) => ok<CloudApiDeployResult>({
    ...COMPLETED,
    created: [],
    updated: [],
    deleted: [],
    warnings: [],
    unconfiguredRequired: [], unconfiguredRequiredEntries: [],
    undeclaredReads: [], triggerSummary: triggerSummary as CloudApiDeployResult['triggerSummary'], sharedLambdas: [], containerPools: [], customPaths: [],
    authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] },
  });

  it('prints the rows after the push step and its completed line, task then trigger id, and nothing when no trigger is declared', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({ resolve: async () => deployedWith(TRIGGERS) });

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.infos).toEqual([
      COMPLETED_LINE,
      'Triggers (2):\n  daily-lead-digest  nightly  schedule  every day at 08:00 Europe/Rome\n  sync-crm           poll     schedule  every 15 minutes',
    ]);
    // The rows follow the cloud code step, which runs before the UI and the cache.
    expect(harness.steps).toEqual(['Pushing cloud code...', 'Pushing UI...', 'Invalidating cache...']);

    const bare = makeHarness();
    bare.push.mockReturnValueOnce({ resolve: async () => deployedWith([]) });
    await bare.commandPush.execute(bare.workspaceConfig, project.root, {});
    expect(bare.infos).toEqual([COMPLETED_LINE]);
  });

  it.each(['push', 'cloud push'])('walde %s prints the triggers of the workflows after those of the tasks', async (command) => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const harness = makeHarness();
    const workflowTriggerSummary = [
      { workflowName: 'handle-customer-request', triggerId: 'monday-check', kind: 'schedule' as const, description: 'every monday at 08:00 Europe/Rome' },
      { workflowName: 'handle-customer-request', triggerId: 'received', kind: 'event' as const, description: 'request.received' },
    ];
    harness.push.mockReturnValueOnce({ resolve: async () => ok({ ...deployedWith(TRIGGERS).unwrap(), workflowTriggerSummary }) });

    await (command === 'push'
      ? harness.commandPush.execute(harness.workspaceConfig, project.root, {})
      : harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {}));

    expect(harness.infos).toEqual([
      COMPLETED_LINE,
      expect.stringMatching(/^Triggers \(2\):/),
      'Workflow triggers (2):\n  handle-customer-request  monday-check  schedule  every monday at 08:00 Europe/Rome\n  handle-customer-request  received      event     request.received',
    ]);
  });

  it('walde cloud push prints the same rows after its own push step', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({ resolve: async () => deployedWith(TRIGGERS) });

    await harness.commandCloudPush.executeResolved(harness.workspaceConfig, project.root, {});

    expect(harness.infos).toEqual([
      COMPLETED_LINE,
      'Triggers (2):\n  daily-lead-digest  nightly  schedule  every day at 08:00 Europe/Rome\n  sync-crm           poll     schedule  every 15 minutes',
    ]);
  });
});
