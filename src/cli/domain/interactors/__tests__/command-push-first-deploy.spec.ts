import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_CLOUD_DEPLOY_CHANGES, MakeWaldeAdmin, WaldeNewerContentKeptError, err, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, ProjectWorkspaceConfig, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { CommandPush } from '@/cli/domain/interactors/command-push';
import type { CommandPushOptions } from '@/cli/domain/interactors/command-push';
import { Config } from '@/cli/domain/entities/Config';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import type { PushOutcome } from '@/cli/domain/ports/out/push-outcome-writer';
import { firstDeployFromEnvironment } from '@/cli/infra/adapters/first-deploy-from-environment';

/** `walde push` as a project's first deploy keeps what was already pushed to the site (#2160). */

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
const FIRST_DEPLOY = { firstDeploy: { placeholderEtags: ['etag-1'], isStarter: true } };

let tempDir: string;

function harness(site: { cloudKept?: boolean; pageKept?: boolean; uiError?: Error } = {}) {
  const outcomes: PushOutcome[] = [];
  const cloudPush = vi.fn((_options: { firstDeploy?: { isStarter: boolean } }) => ({
    resolve: async () => (site.cloudKept === true
      ? err(new WaldeNewerContentKeptError('cloud-code'))
      : ok({ deployId: 'deploy-1', deployState: 'completed', changes: EMPTY_CLOUD_DEPLOY_CHANGES, publishedTaskVersions: [], keptTaskVersions: [], publishedWorkflows: [] })),
  }));
  const uploadUi = vi.fn((_options: unknown) => ({
    resolve: async () => (site.uiError !== undefined ? err(site.uiError) : site.pageKept === true ? err(new WaldeNewerContentKeptError('ui')) : ok(undefined)),
  }));
  const invalidateCache = vi.fn(() => ({ resolve: async () => ok({ invalidationId: 'inv-1' }) }));
  vi.mocked(MakeWaldeAdmin).mockReturnValue({
    site: () => ({
      cloud: () => ({ tasks: () => ({ directories: () => ({ push: cloudPush }) }) }),
      uploadUiFromFolder: uploadUi,
      invalidateCache,
    }),
  } as unknown as WaldeAdmin);
  const presenter = {
    startStep: vi.fn(), completeStep: vi.fn(), presentStepInfo: vi.fn(), presentStepWarning: vi.fn(), failStep: vi.fn(), presentError: vi.fn(),
  } satisfies IPushPresenter;
  const command = new CommandPush(
    { execute: async () => ({ siteId: 'site-prod' }) } as never,
    presenter,
    {} as CredentialsProvider,
    { execute: async () => new Config(SETTINGS) } as unknown as ILoadConfig,
    { install: async () => undefined } as never,
    { check: async () => ({ passed: true, output: '' }), watch: vi.fn() } as never,
    { write: async (outcome: PushOutcome) => { outcomes.push(outcome); } },
  );
  const workspaceConfig = {
    projectId: 'proj-1',
    ui: { workingDirectory: './dev/ui', distFolder: 'dist', buildCommand: null },
  } as unknown as ProjectWorkspaceConfig;
  return { outcomes, cloudPush, uploadUi, invalidateCache, presenter, run: (options: CommandPushOptions) => command.execute(workspaceConfig, tempDir, options) };
}

describe('CommandPush as a first deploy', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-push-first-'));
    fs.mkdirSync(path.join(tempDir, 'dev/ui/dist'), { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'dev/ui/dist/index.html'), 'page');
    fs.mkdirSync(path.join(tempDir, 'dev/cloud/src/tasks'), { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('publishes both parts, each as a first deploy, when nothing was pushed', async () => {
    const { outcomes, cloudPush, uploadUi, run } = harness();
    await run(FIRST_DEPLOY);
    expect(cloudPush).toHaveBeenCalledWith(expect.objectContaining({ firstDeploy: { isStarter: true } }));
    expect(uploadUi).toHaveBeenCalledWith(expect.objectContaining({ firstDeploy: { placeholderEtags: ['etag-1'] } }));
    expect(outcomes).toEqual([{ state: 'completed', step: null, message: null, uiPublished: true, cloudDeployId: 'deploy-1' }]);
  });

  it('completes without publishing the UI when a page was pushed first', async () => {
    const { outcomes, invalidateCache, presenter, run } = harness({ pageKept: true });
    await run(FIRST_DEPLOY);
    expect(outcomes).toEqual([{ state: 'completed', step: null, message: null, uiPublished: false, cloudDeployId: 'deploy-1' }]);
    expect(presenter.presentStepWarning).toHaveBeenCalledWith(expect.stringContaining('its page was kept'));
    expect(presenter.failStep).not.toHaveBeenCalled();
    expect(invalidateCache).toHaveBeenCalled();
  });

  it('fails with the reason when the page could not be checked', async () => {
    const { outcomes, run } = harness({ uiError: new Error('It could not be checked') });
    await expect(run(FIRST_DEPLOY)).rejects.toThrow('It could not be checked');
    expect(outcomes).toEqual([{ state: 'failed', step: 'ui-push', message: 'It could not be checked', uiPublished: false, cloudDeployId: 'deploy-1' }]);
  });

  it('completes and uploads no UI when cloud code was pushed first', async () => {
    const { outcomes, uploadUi, presenter, run } = harness({ cloudKept: true });
    await run(FIRST_DEPLOY);
    expect(uploadUi).not.toHaveBeenCalled();
    expect(outcomes).toEqual([{ state: 'completed', step: null, message: null, uiPublished: false, cloudDeployId: null }]);
    expect(presenter.presentStepWarning).toHaveBeenCalledWith(expect.stringContaining('it was kept'));
  });

  it('puts no condition on any other push', async () => {
    const { cloudPush, uploadUi, run } = harness();
    await run({});
    expect(cloudPush.mock.calls[0][0]).not.toHaveProperty('firstDeploy');
    expect(uploadUi.mock.calls[0][0]).toMatchObject({ path: path.join(tempDir, 'dev/ui/dist') });
    expect(uploadUi.mock.calls[0][0]).not.toHaveProperty('firstDeploy');
  });

  it('is a first deploy only when the deploy container names the placeholder', () => {
    expect(firstDeployFromEnvironment({})).toEqual({});
    expect(firstDeployFromEnvironment({ WALDE_PUSH_PLACEHOLDER_ETAGS: '' })).toEqual({});
    expect(firstDeployFromEnvironment({ WALDE_PUSH_PLACEHOLDER_ETAGS: 'a,b' })).toEqual({ firstDeploy: { placeholderEtags: ['a', 'b'], isStarter: false } });
  });

  it('brings the platform\'s starter only when the deploy container says so (#2311)', () => {
    const firstDeploy = { WALDE_PUSH_PLACEHOLDER_ETAGS: 'a' };
    expect(firstDeployFromEnvironment({ ...firstDeploy, WALDE_PUSH_IS_STARTER: 'true' })).toEqual({ firstDeploy: { placeholderEtags: ['a'], isStarter: true } });
    expect(firstDeployFromEnvironment({ ...firstDeploy, WALDE_PUSH_IS_STARTER: '' })).toEqual({ firstDeploy: { placeholderEtags: ['a'], isStarter: false } });
    expect(firstDeployFromEnvironment({ WALDE_PUSH_IS_STARTER: 'true' })).toEqual({});
  });
});
