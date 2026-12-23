import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MakeWaldeAdmin, WaldeDeployError, WaldeValidationError, err, none, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, ProjectChange, SiteEnvironmentEntry, StageDeployment, WaldeAdmin, WaldeAdminConfigData, S3ClientFactory } from '@walde.ai/sdk';

import { CommandDeployList } from '@/cli/domain/interactors/command-deploy-list';
import { CommandDeployRestore } from '@/cli/domain/interactors/command-deploy-restore';
import { CommandDeployStatus } from '@/cli/domain/interactors/command-deploy-status';
import type { DeployProjectDependencies } from '@/cli/domain/interactors/deploy-project-context';
import { Config } from '@/cli/domain/entities/Config';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IDeployPresenter } from '@/cli/domain/ports/presenters/i-deploy-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test', wsEndpoint: 'wss://ws.walde.test', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory,
};

const id = (short: string): string => short.padEnd(40, '0');

function change(short: string, deployments: ProjectChange['deployments'] = {}): ProjectChange {
  return { changeId: id(short), title: `title ${short}`, message: `title ${short}`, author: 'A', createdAt: '2026-12-01T00:00:00Z', deployments };
}

function deployment(short: string, extra: Partial<StageDeployment> = {}): StageDeployment {
  return {
    deploymentId: `01KC${short.toUpperCase()}`.padEnd(26, '0'), stageName: 'prod', siteId: 'site-prod', changeId: id(short), title: `title ${short}`,
    trigger: 'push', requestedAt: '2026-12-17T11:20:00Z', state: 'completed', finishedAt: '2026-12-17T11:21:04Z', ui: 'published', cloudDeployId: null,
    ...extra,
  } as StageDeployment;
}

const NOTHING_LIVE = new WaldeValidationError('deploy/nothing-live: prod has no completed deployment', { statusCode: 404 });

interface Fake {
  changes: ProjectChange[][];
  live: Record<string, StageDeployment | Error>;
  byId: Record<string, StageDeployment>;
  deployOutcome: () => ReturnType<typeof ok> | ReturnType<typeof err>;
  getChange: (changeId: string) => ProjectChange | Error;
  /** The entries `site().environment().get()` answers; an Error makes the read fail. */
  environment?: SiteEnvironmentEntry[] | Error;
}

const UNSET_ENTRIES: SiteEnvironmentEntry[] = [
  { name: 'EODHD_API_TOKEN', kind: 'secret', required: true, usedBy: ['get-plan', 'get-rates'], configured: false, updatedAt: '' },
  { name: 'LOG_LEVEL', kind: 'variable', required: false, usedBy: ['get-plan'], configured: false, value: none(), updatedAt: '' },
];
const UNSET = [{ name: 'EODHD_API_TOKEN', kind: 'secret', usedBy: ['get-plan', 'get-rates'] }];

function install(fake: Fake) {
  const listChanges = vi.fn((params: { limit: number; before?: string }) => ({
    resolve: async () => {
      const index = params.before === undefined ? 0 : fake.changes.findIndex((page) => page[0]?.changeId === params.before) ;
      const pageIndex = index < 0 ? 0 : index;
      const page = fake.changes[pageIndex] ?? [];
      const next = fake.changes[pageIndex + 1];
      return ok({ stages: ['staging', 'prod'], changes: page, total: fake.changes.flat().length, nextBefore: next === undefined ? null : next[0]!.changeId });
    },
  }));
  const deploy = vi.fn(() => ({ resolve: async () => fake.deployOutcome() }));
  const stage = vi.fn(({ name }: { name: string }) => ({
    deployment: (params?: { deploymentId: string }) => ({
      status: () => ({
        resolve: async () => {
          const found = params === undefined ? fake.live[name] ?? NOTHING_LIVE : fake.byId[params.deploymentId];
          return found instanceof Error ? err(found) : found === undefined ? err(new WaldeValidationError('deploy/deployment-not-found: x')) : ok(found);
        },
      }),
    }),
    deployments: () => ({ list: () => ({ resolve: async () => ok({ deployments: Object.values(fake.byId), nextBefore: null }) }) }),
    deploy,
  }));
  const project = {
    get: () => ({ resolve: async () => ok({ name: 'Bonanno', stages: [{ name: 'staging', siteId: 's1' }, { name: 'prod', siteId: 's2' }] }) }),
    changes: () => ({ list: listChanges }),
    change: ({ changeId }: { changeId: string }) => ({
      get: () => ({ resolve: async () => { const found = fake.getChange(changeId); return found instanceof Error ? err(found) : ok(found); } }),
    }),
    stage,
  };
  const environment = vi.fn(() => ({
    get: () => ({ resolve: async () => (fake.environment instanceof Error ? err(fake.environment.message) : ok({ siteId: 'site-prod', entries: fake.environment ?? [] })) }),
  }));
  const site = vi.fn(() => ({ deploy: () => ({ status: () => ({ resolve: async () => ok({ changes: { tasks: { deployed: 4 } } }) }) }), environment }));
  vi.mocked(MakeWaldeAdmin).mockReturnValue({ project: () => project, site } as unknown as WaldeAdmin);
  return { listChanges, deploy, stage };
}

function presenter(answer = 'prod'): IDeployPresenter {
  return {
    presentChanges: vi.fn(), presentStageDeployments: vi.fn(), presentJson: vi.fn(), presentRestorePreview: vi.fn(),
    askStageName: vi.fn(async () => answer), presentDeploying: vi.fn(), presentDeployCompleted: vi.fn(), presentDeployFailed: vi.fn(),
    presentDeployRefused: vi.fn(), presentDeployUnknown: vi.fn(), presentStatus: vi.fn(), presentError: vi.fn(),
  } as never;
}

const deps: DeployProjectDependencies = {
  credentialsProvider: {} as CredentialsProvider,
  configLoader: { execute: async () => new Config(SETTINGS) } as unknown as ILoadConfig,
  workspaceLookup: { findWorkspace: async () => ({ projectId: 'proj-1' }) },
};

const BASE_FAKE: Fake = {
  changes: [[change('9f3c2a1'), change('77d1f05'), change('c0d4e77')]],
  live: { prod: deployment('77d1f05') },
  byId: {},
  deployOutcome: () => ok(deployment('c0d4e77')),
  getChange: (changeId) => change(changeId.startsWith('c0d4') ? 'c0d4e77' : changeId),
};

describe('walde deploy restore', () => {
  beforeEach(() => { vi.mocked(MakeWaldeAdmin).mockReset(); });

  it('needs --target', async () => {
    await expect(new CommandDeployRestore(deps, presenter()).execute({ changeId: 'c0d4e77' })).rejects.toThrow('walde deploy restore needs --target <stage>.');
  });

  it('refuses a stage the project does not have', async () => {
    install(BASE_FAKE);
    await expect(new CommandDeployRestore(deps, presenter()).execute({ changeId: 'c0d4e77', target: 'dev' }))
      .rejects.toThrow('Project Bonanno has no stage "dev". Its stages: staging, prod.');
  });

  it('previews, asks for the stage name, deploys and reports completion', async () => {
    const { deploy } = install(BASE_FAKE);
    const view = presenter('prod');
    await new CommandDeployRestore(deps, view).execute({ changeId: 'c0d4e77', target: 'prod' });
    expect(view.presentRestorePreview).toHaveBeenCalledWith({
      stageName: 'prod',
      live: { changeId: id('77d1f05'), title: 'title 77d1f05' },
      target: { changeId: id('c0d4e77'), title: 'title c0d4e77' },
      leaving: 1,
    });
    expect(view.askStageName).toHaveBeenCalled();
    expect(deploy).toHaveBeenCalledWith({ changeId: id('c0d4e77') });
    expect(view.presentDeployCompleted).toHaveBeenCalledWith(deployment('c0d4e77'), []);
  });

  it('reports the required entries without a value after a deployment that pushed cloud code (#1942)', async () => {
    const pushed = deployment('c0d4e77', { cloudDeployId: 'cd-1' } as Partial<StageDeployment>);
    install({ ...BASE_FAKE, deployOutcome: () => ok(pushed), environment: UNSET_ENTRIES });
    const view = presenter('prod');
    await new CommandDeployRestore(deps, view).execute({ changeId: 'c0d4e77', target: 'prod' });
    expect(view.presentDeployCompleted).toHaveBeenCalledWith(pushed, UNSET);
  });

  it('deploys nothing when the typed name does not match', async () => {
    const { deploy } = install(BASE_FAKE);
    await expect(new CommandDeployRestore(deps, presenter('staging')).execute({ changeId: 'c0d4e77', target: 'prod' }))
      .rejects.toThrow('The name does not match prod. Nothing was deployed.');
    expect(deploy).not.toHaveBeenCalled();
  });

  it('leaves the count out when the target is newer, or nothing is live, and counts past five pages', async () => {
    install({ ...BASE_FAKE, getChange: () => change('9f3c2a1') });
    const newer = presenter();
    await new CommandDeployRestore(deps, newer).execute({ changeId: '9f3c', target: 'prod', yes: true });
    expect(vi.mocked(newer.presentRestorePreview).mock.calls[0]![0]).toMatchObject({ leaving: null });
    expect(newer.askStageName).not.toHaveBeenCalled();

    install({ ...BASE_FAKE, live: {} });
    const none = presenter();
    await new CommandDeployRestore(deps, none).execute({ changeId: 'c0d4', target: 'prod', yes: true });
    expect(vi.mocked(none.presentRestorePreview).mock.calls[0]![0]).toMatchObject({ live: null, leaving: null });

    const pages = Array.from({ length: 6 }, (_, page) => Array.from({ length: 50 }, (_, row) => change(`${page}${row}`.padStart(4, 'a'))));
    pages[0]![0] = change('77d1f05');
    pages[5]![0] = change('c0d4e77');
    const { listChanges } = install({ ...BASE_FAKE, changes: pages });
    const far = presenter();
    await new CommandDeployRestore(deps, far).execute({ changeId: 'c0d4', target: 'prod', yes: true });
    expect(vi.mocked(far.presentRestorePreview).mock.calls[0]![0]).toMatchObject({ leaving: 'more-than-250' });
    expect(listChanges).toHaveBeenCalledTimes(5);
  });

  it('reports a refusal, and a failure read again for its times', async () => {
    install({ ...BASE_FAKE, deployOutcome: () => err(new WaldeDeployError('deploy/busy: prod has a deployment in progress (X); wait for it to end', { outcome: 'refused', deploymentId: '' })) });
    const refused = presenter();
    await new CommandDeployRestore(deps, refused).execute({ changeId: 'c0d4', target: 'prod', yes: true });
    expect(refused.presentDeployRefused).toHaveBeenCalledWith('deploy/busy: prod has a deployment in progress (X); wait for it to end');

    const failedRow = deployment('c0d4e77', { state: 'failed', reason: 'ui-build', message: 'npm ci' } as Partial<StageDeployment>);
    install({
      ...BASE_FAKE,
      byId: { [failedRow.deploymentId]: failedRow },
      deployOutcome: () => err(new WaldeDeployError('ui-build: npm ci', { outcome: 'failed', deploymentId: failedRow.deploymentId, reason: 'ui-build' })),
    });
    const failed = presenter();
    await new CommandDeployRestore(deps, failed).execute({ changeId: 'c0d4', target: 'prod', yes: true });
    expect(failed.presentDeployFailed).toHaveBeenCalledWith('prod', failedRow.deploymentId, failedRow, 'ui-build: npm ci');
  });
});

describe('walde deploy list and status', () => {
  beforeEach(() => { vi.mocked(MakeWaldeAdmin).mockReset(); });

  it('lists the changes with a default limit of 20, or prints the payload with --json', async () => {
    const { listChanges } = install(BASE_FAKE);
    const view = presenter();
    await new CommandDeployList(deps, view).execute({});
    expect(listChanges).toHaveBeenCalledWith({ limit: 20 });
    expect(view.presentChanges).toHaveBeenCalledWith('Bonanno', expect.objectContaining({ total: 3 }));
    await new CommandDeployList(deps, view).execute({ json: true, limit: '5', before: 'abcd' });
    expect(listChanges).toHaveBeenLastCalledWith({ limit: 5, before: 'abcd' });
    expect(view.presentJson).toHaveBeenCalled();
  });

  it('marks the live deployment of a stage with --target', async () => {
    install(BASE_FAKE);
    const view = presenter();
    await new CommandDeployList(deps, view).execute({ target: 'prod' });
    expect(view.presentStageDeployments).toHaveBeenCalledWith('Bonanno', 'prod', expect.anything(), deployment('77d1f05').deploymentId);
    install({ ...BASE_FAKE, live: {} });
    await new CommandDeployList(deps, view).execute({ target: 'prod' });
    expect(view.presentStageDeployments).toHaveBeenLastCalledWith('Bonanno', 'prod', expect.anything(), null);
  });

  it('reads the live deployment of every stage, a change\'s cell on a stage, or a deployment id', async () => {
    const failedRow = deployment('e12a8c4', { state: 'failed', reason: 'ui-build', message: 'm' } as Partial<StageDeployment>);
    install({
      ...BASE_FAKE,
      byId: { [failedRow.deploymentId]: failedRow },
      getChange: () => change('e12a8c4', { prod: { state: 'failed', deploymentId: failedRow.deploymentId, requestedAt: 'x', reason: 'ui-build', message: 'm' } }),
    });
    const all = presenter();
    await new CommandDeployStatus(deps, all).execute({});
    expect(all.presentStatus).toHaveBeenCalledWith([
      { heading: 'staging', deployment: null, cloudCode: null, unconfiguredRequired: [] },
      { heading: 'prod', deployment: deployment('77d1f05'), cloudCode: 'none', unconfiguredRequired: [] },
    ]);

    const byCommit = presenter();
    await new CommandDeployStatus(deps, byCommit).execute({ ref: 'e12a8c4', target: 'prod' });
    expect(byCommit.presentStatus).toHaveBeenCalledWith([{ heading: null, deployment: failedRow, cloudCode: null, unconfiguredRequired: [] }]);

    const byId = presenter();
    await new CommandDeployStatus(deps, byId).execute({ ref: failedRow.deploymentId, target: 'prod' });
    expect(byId.presentStatus).toHaveBeenCalledWith([{ heading: null, deployment: failedRow, cloudCode: null, unconfiguredRequired: [] }]);
  });

  // #1942: a deploy with required entries unset showed only "62 tasks deployed".
  it('lists the required entries without a value for what the stage serves now, never for an older deployment, and never fails on the read', async () => {
    const live = deployment('77d1f05', { cloudDeployId: 'cd-1' } as Partial<StageDeployment>);
    const older = deployment('c0d4e77', { cloudDeployId: 'cd-0' } as Partial<StageDeployment>);
    install({ ...BASE_FAKE, live: { prod: live }, byId: { [older.deploymentId]: older, [live.deploymentId]: live }, environment: UNSET_ENTRIES });

    const now = presenter();
    await new CommandDeployStatus(deps, now).execute({ target: 'prod' });
    expect(now.presentStatus).toHaveBeenCalledWith([{ heading: null, deployment: live, cloudCode: 'no resource changes', unconfiguredRequired: UNSET }]);

    const liveById = presenter();
    await new CommandDeployStatus(deps, liveById).execute({ ref: live.deploymentId, target: 'prod' });
    expect(liveById.presentStatus).toHaveBeenCalledWith([{ heading: null, deployment: live, cloudCode: 'no resource changes', unconfiguredRequired: UNSET }]);

    const olderById = presenter();
    await new CommandDeployStatus(deps, olderById).execute({ ref: older.deploymentId, target: 'prod' });
    expect(olderById.presentStatus).toHaveBeenCalledWith([{ heading: null, deployment: older, cloudCode: 'no resource changes', unconfiguredRequired: [] }]);

    install({ ...BASE_FAKE, live: { prod: live }, environment: new Error('home.environment.list is not granted') });
    const refused = presenter();
    await new CommandDeployStatus(deps, refused).execute({ target: 'prod' });
    expect(refused.presentStatus).toHaveBeenCalledWith([{ heading: null, deployment: live, cloudCode: 'no resource changes', unconfiguredRequired: [] }]);
  });
});
