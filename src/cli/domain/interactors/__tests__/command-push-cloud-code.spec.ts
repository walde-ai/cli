import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MakeWaldeAdmin, err, ok } from '@walde.ai/sdk';
import type { CloudApiDeployResult, CredentialsProvider, ProjectWorkspaceConfig, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';

import { CommandCloudApiPush } from '@/cli/domain/interactors/command-cloud-api-push';
import { CommandCloudPush } from '@/cli/domain/interactors/command-cloud-push';
import { CommandPush } from '@/cli/domain/interactors/command-push';
import { Config } from '@/cli/domain/entities/Config';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import { ICloudDependencyInstaller } from '@/cli/domain/ports/out/cloud-dependency-installer';
import type { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';

/**
 * `walde push` installs cloud deps, runs `Type-checking cloud code...` when
 * `dev/cloud/package.json` exists, builds/pushes UI, invalidates cache, and
 * pushes the cloud code as its last step when `dev/cloud/src/tasks`,
 * `dev/cloud/src/apis`, `dev/cloud/src/stores` or `dev/cloud/src/user-pools`
 * exists. `walde cloud push` pushes every task, store and user pool under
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
      created: [],
      updated: [],
      deleted: [],
      warnings: [],
      unconfiguredRequired: [],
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
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('runs Type-checking cloud code right after Installing cloud dependencies and before Pushing UI', async () => {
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
      'Pushing UI...',
      'Invalidating cache...',
      'Pushing cloud code...',
    ]);
    expect(harness.typeCheck).toHaveBeenCalledWith({
      workspaceRoot: project.root,
      cloudDirectory: project.dir('dev/cloud'),
    });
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

  it('pushes the cloud code last, labelled Pushing cloud code, with tasks/, apis/, stores/ and user-pools/', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true, 'dev/cloud/src/stores': true });
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.steps).toEqual(['Pushing UI...', 'Invalidating cache...', 'Pushing cloud code...']);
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

    expect(harness.steps).toEqual(['Pushing UI...', 'Invalidating cache...', 'Pushing cloud code...']);
    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('dev/cloud/src/tasks'), project.dir('dev/cloud/src/apis')],
      stores: project.dir('dev/cloud/src/stores'),
      userPools: project.dir('dev/cloud/src/user-pools'),
    });

    const poolsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-push-pools-'));
    try {
      fs.mkdirSync(path.join(poolsDir, 'dev/cloud/src/user-pools'), { recursive: true });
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
  });

  it('prints each warning returned by CloudApiDeployResult after Pushing cloud code completes', async () => {
    const project = makeProject({ 'dev/cloud/src/stores': true });
    const harness = makeHarness();
    const warning = "Store 'leads': part of schema 2026-12-05 cannot be checked by the platform. Edits from the hub, the CLI and the admin SDK skip those rules; your handlers still enforce them.";
    harness.push.mockReturnValueOnce({ resolve: async () => ok({ created: [], updated: [], deleted: [], warnings: [warning], unconfiguredRequired: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }) });

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.warnings).toEqual([warning]);
  });

  it('prints the rendered auth summary after Pushing cloud code when user pools are declared, and prints nothing when none exist', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({
      resolve: async () => ok({
        created: [],
        updated: [],
        deleted: [],
        warnings: [],
        unconfiguredRequired: [],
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
      [
        'Auth summary (users):',
        '  Public (1):        submit-contact-form',
        '  Authenticated (1): get-my-cart',
        '  Restricted (1):    delete-comment (groups: admin)',
      ].join('\n'),
    ]);

    const emptyHarness = makeHarness();
    await emptyHarness.commandPush.execute(emptyHarness.workspaceConfig, project.root, {});
    expect(emptyHarness.infos).toEqual([]);
  });

  it('pushes tasks/, apis/, stores/ and user-pools/ together when dev/cloud/src/tasks exists', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true, 'dev/cloud/src/stores': true });
    const harness = makeHarness();

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.steps).toEqual(['Pushing UI...', 'Invalidating cache...', 'Pushing cloud code...']);
    expect(harness.directories).toHaveBeenCalledTimes(1);
    expect(harness.directories).toHaveBeenCalledWith({
      tasks: [project.dir('dev/cloud/src/tasks'), project.dir('dev/cloud/src/apis')],
      stores: project.dir('dev/cloud/src/stores'),
      userPools: project.dir('dev/cloud/src/user-pools'),
    });
  });

  it('prints an unconfigured required task warning after Pushing cloud code completes', async () => {
    const project = makeProject({ 'dev/cloud/src/tasks': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({
      resolve: async () => ok({ created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: ['CRM_API_TOKEN'], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }),
    });

    await harness.commandPush.execute(harness.workspaceConfig, project.root, {});

    expect(harness.warnings).toEqual([
      'Required configuration without a value: CRM_API_TOKEN. Its task answers an error until you set it: walde env set CRM_API_TOKEN',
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
    expect(harness.steps).toEqual(['Installing cloud dependencies...', 'Syncing user pool registries...', 'Type-checking cloud code...']);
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
    harness.push.mockReturnValueOnce({ resolve: async () => ok({ created: [], updated: [], deleted: [], warnings: [warning], unconfiguredRequired: [], authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] } }) });

    await harness.commandCloudApiPush.executeResolved(harness.workspaceConfig, project.root, {});

    expect(harness.warnings).toEqual([warning]);
  });

  it('prints the rendered auth summary after Pushing cloud APIs when user pools are declared', async () => {
    const project = makeProject({ 'dev/cloud/src/apis': true });
    const harness = makeHarness();
    harness.push.mockReturnValueOnce({
      resolve: async () => ok({
        created: [],
        updated: [],
        deleted: [],
        warnings: [],
        unconfiguredRequired: [],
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
