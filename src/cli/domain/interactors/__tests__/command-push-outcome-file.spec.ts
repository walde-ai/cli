import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EMPTY_CLOUD_DEPLOY_CHANGES, MakeWaldeAdmin, WaldeCloudDeployError, err, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, ProjectWorkspaceConfig, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';

import { CommandPush } from '@/cli/domain/interactors/command-push';
import { Config } from '@/cli/domain/entities/Config';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import type { ICloudDependencyInstaller } from '@/cli/domain/ports/out/cloud-dependency-installer';
import type { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';
import type { PushOutcome } from '@/cli/domain/ports/out/push-outcome-writer';
import { PushOutcomeFileWriter } from '@/cli/infra/adapters/push-outcome-file-writer';

/**
 * `walde push` records how it ended when the deploy container names an
 * outcome file: the failed step's id (`push` outside any step), the message,
 * whether Pushing UI completed, and the cloud code deploy id.
 */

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
const DEPLOY_ID = 'site-prod-deploy-1797374640113';

let tempDir: string;

function harness(options: {
  cloudPush?: () => Promise<unknown>;
  uploadUi?: () => Promise<unknown>;
  buildCommand?: string | null;
  writer?: boolean;
} = {}) {
  const outcomes: PushOutcome[] = [];
  const push = vi.fn(() => ({
    resolve: options.cloudPush ?? (async () => ok({
      deployId: DEPLOY_ID, deployState: 'completed', changes: EMPTY_CLOUD_DEPLOY_CHANGES, publishedTaskVersions: [], keptTaskVersions: [], publishedWorkflows: [], containerWarnings: [],
      created: [], updated: [], deleted: [], warnings: [], unconfiguredRequired: [], unconfiguredRequiredEntries: [],
      authSummary: { defaultPool: '', public: [], authenticated: [], restricted: [] },
    })),
  }));
  const site = vi.fn(() => ({
    cloud: () => ({ tasks: () => ({ directories: () => ({ push }) }) }),
    uploadUiFromFolder: () => ({ resolve: options.uploadUi ?? (async () => ok({ uploaded: 1 })) }),
    invalidateCache: () => ({ resolve: async () => ok({ invalidationId: 'inv-1' }) }),
  }));
  vi.mocked(MakeWaldeAdmin).mockReturnValue({ site } as unknown as WaldeAdmin);
  const presenter: IPushPresenter = {
    startStep: vi.fn(), completeStep: vi.fn(), presentStepInfo: vi.fn(), presentStepWarning: vi.fn(), failStep: vi.fn(), presentError: vi.fn(),
  };
  const typeChecker: ICloudTypeChecker = { check: vi.fn(async () => ({ passed: true, output: '' })), watch: vi.fn() };
  const command = new CommandPush(
    { execute: async () => ({ siteId: 'site-prod' }) } as never,
    presenter,
    {} as CredentialsProvider,
    { execute: async () => new Config(SETTINGS) } as unknown as ILoadConfig,
    { install: vi.fn(async () => undefined) } as unknown as ICloudDependencyInstaller,
    typeChecker,
    options.writer === false ? null : { write: async (outcome: PushOutcome) => { outcomes.push(outcome); } },
  );
  const workspaceConfig = {
    projectId: 'proj-1',
    ui: { workingDirectory: './dev/ui', distFolder: 'dist', buildCommand: options.buildCommand ?? null },
  } as unknown as ProjectWorkspaceConfig;
  return { outcomes, run: () => command.execute(workspaceConfig, tempDir, {}) };
}

describe('CommandPush outcome file', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-push-outcome-'));
    fs.mkdirSync(path.join(tempDir, 'dev/ui/dist'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'dev/ui/dist/index.html'), 'page');
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('records a completed push with the cloud code deploy id and the UI published', async () => {
    fs.mkdirSync(path.join(tempDir, 'dev/cloud/src/tasks'), { recursive: true });
    const { outcomes, run } = harness();
    await run();
    expect(outcomes).toEqual([{ state: 'completed', step: null, message: null, uiPublished: true, cloudDeployId: DEPLOY_ID }]);
  });

  it('records a push without cloud code with a null cloud code deploy id', async () => {
    const { outcomes, run } = harness();
    await run();
    expect(outcomes).toEqual([{ state: 'completed', step: null, message: null, uiPublished: true, cloudDeployId: null }]);
  });

  it('records the failed step id and the error message', async () => {
    const { outcomes, run } = harness({ buildCommand: 'exit 3' });
    await expect(run()).rejects.toThrow();
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({ state: 'failed', step: 'ui-build', uiPublished: false, cloudDeployId: null });
    expect(outcomes[0]?.message).toContain('exit 3');
  });

  it('takes the cloud code deploy id from a WaldeCloudDeployError', async () => {
    fs.mkdirSync(path.join(tempDir, 'dev/cloud/src/tasks'), { recursive: true });
    const failure = new WaldeCloudDeployError('The cloud code deploy failed during functions. boom', { outcome: 'failed', deployId: DEPLOY_ID, stage: 'functions' });
    const { outcomes, run } = harness({ cloudPush: async () => err(failure) });
    await expect(run()).rejects.toBe(failure);
    expect(outcomes).toEqual([{
      state: 'failed', step: 'cloud-push', message: failure.message, uiPublished: false, cloudDeployId: DEPLOY_ID,
    }]);
  });

  it('names an error outside any step push and cuts the message at 1,000 characters', async () => {
    fs.rmSync(path.join(tempDir, 'dev/ui/dist'), { recursive: true });
    const { outcomes, run } = harness();
    await expect(run()).rejects.toThrow('does not exist');
    expect(outcomes[0]).toMatchObject({ state: 'failed', step: 'push', uiPublished: false });

    fs.mkdirSync(path.join(tempDir, 'dev/ui/dist'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'dev/ui/dist/index.html'), 'page');
    const long = harness({ uploadUi: async () => err(new Error('x'.repeat(1_500))) });
    await expect(long.run()).rejects.toThrow();
    expect(long.outcomes[0]).toMatchObject({ state: 'failed', step: 'ui-push', uiPublished: false });
    expect(long.outcomes[0]?.message).toHaveLength(1_000);
  });

  it('marks the UI published when only the cache invalidation is left', async () => {
    const { outcomes, run } = harness();
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      site: () => ({
        uploadUiFromFolder: () => ({ resolve: async () => ok({ uploaded: 1 }) }),
        invalidateCache: () => ({ resolve: async () => err(new Error('throttled')) }),
      }),
    } as unknown as WaldeAdmin);
    await expect(run()).rejects.toThrow('throttled');
    expect(outcomes).toEqual([{ state: 'failed', step: 'cache-invalidate', message: 'throttled', uiPublished: true, cloudDeployId: null }]);
  });

  it('writes nothing without a writer, and the file writer follows WALDE_PUSH_OUTCOME_FILE', async () => {
    const { outcomes, run } = harness({ writer: false });
    await run();
    expect(outcomes).toEqual([]);

    expect(PushOutcomeFileWriter.fromEnvironment({})).toBeNull();
    const file = path.join(tempDir, 'outcome.json');
    const writer = PushOutcomeFileWriter.fromEnvironment({ WALDE_PUSH_OUTCOME_FILE: file });
    await writer?.write({ state: 'completed', step: null, message: null, uiPublished: true, cloudDeployId: null });
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ state: 'completed', step: null, message: null, uiPublished: true, cloudDeployId: null });
  });
});
