import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  EMPTY_CLOUD_DEPLOY_CHANGES,
  MakeWaldeAdmin,
  SiteDeployFuture,
  SiteDeploysFuture,
  WaldeConfigurationError,
  WaldeValidationError,
  err,
  ok,
} from '@walde.ai/sdk';
import type {
  CloudApiDeploysRepository,
  CloudDeployStatus,
  CloudDeploySummary,
  CredentialsProvider,
  ProjectWorkspaceConfig,
  S3ClientFactory,
  WaldeAdmin,
  WaldeAdminConfigData,
  WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { Config } from '@/cli/domain/entities/Config';
import { CommandCloudDeployList } from '@/cli/domain/interactors/command-cloud-deploy-list';
import { CommandCloudDeployStatus } from '@/cli/domain/interactors/command-cloud-deploy-status';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudDeployPresenter } from '@/cli/domain/ports/presenters/i-cloud-deploy-presenter';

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

const REFUSED: CloudDeploySummary = {
  deployId: 'site-prod-deploy-1797374461832',
  state: 'refused',
  requestedAt: '2026-12-16T09:41:03.412Z',
  finishedAt: '2026-12-16T09:41:06.020Z',
  stage: 'plan',
  reason: 'store/protected-removal',
  message: '[store/protected-removal] ...',
  storeName: 'notes',
};
const COMPLETED: CloudDeploySummary = {
  deployId: 'site-prod-deploy-1797374640113',
  state: 'completed',
  requestedAt: '2026-12-16T09:58:03.118Z',
  finishedAt: '2026-12-16T09:58:21.540Z',
  changes: EMPTY_CLOUD_DEPLOY_CHANGES,
};

function harness(options: {
  workspace?: boolean;
  siteFound?: boolean;
  list?: CloudApiDeploysRepository['list'];
  status?: CloudApiDeploysRepository['status'];
} = {}) {
  const repo: CloudApiDeploysRepository = {
    list: vi.fn(options.list ?? (async () => [REFUSED, COMPLETED])),
    status: vi.fn(options.status ?? (async ({ deployId }) => ({ ...COMPLETED, deployId }))),
  };
  const site = vi.fn(({ id }: { id: string }) => ({
    get: () => ({
      resolve: async () => (options.siteFound === false ? err(`Site '${id}' not found`) : ok({ id, name: 'Bonanno Rappresentanze' })),
    }),
    deploys: () => new SiteDeploysFuture({ cloudApiDeploysRepo: repo, siteId: id }),
    deploy: ({ deployId }: { deployId: string }) => new SiteDeployFuture({ cloudApiDeploysRepo: repo, siteId: id, deployId }),
  }));
  vi.mocked(MakeWaldeAdmin).mockReturnValue({ site } as unknown as WaldeAdmin);

  const workspaceConfigRepo = {
    findWorkspace: vi.fn(async () => (options.workspace === false ? null : ({ projectId: 'proj-1' } as unknown as ProjectWorkspaceConfig))),
  } as unknown as WorkspaceConfigRepo;
  const resolveTarget = { execute: vi.fn(async ({ siteIdOption }: { siteIdOption?: string }) => ({ siteId: siteIdOption ?? 'site-prod' })) } as unknown as ResolveTarget;
  const configLoader = { execute: vi.fn(async () => new Config(SETTINGS)) } as unknown as ILoadConfig;
  const lists: Array<{ site: string; deploys: readonly CloudDeploySummary[] }> = [];
  const statuses: Array<{ site: string; deploy: CloudDeployStatus }> = [];
  const presenter: ICloudDeployPresenter = {
    presentList: (siteLabel, deploys) => lists.push({ site: siteLabel, deploys }),
    presentStatus: (siteLabel, deploy) => statuses.push({ site: siteLabel, deploy }),
  };
  const deps = [{} as CredentialsProvider, workspaceConfigRepo, resolveTarget, configLoader, presenter] as const;
  return {
    repo,
    resolveTarget,
    lists,
    statuses,
    list: new CommandCloudDeployList(...deps),
    status: new CommandCloudDeployStatus(...deps),
  };
}

async function userErrorOf(run: Promise<void>): Promise<string> {
  const error = await run.then(() => undefined, (thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(UserError);
  return (error as UserError).message;
}

describe('walde cloud deploy list', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists the default ten deploys of the workspace stage, labelled with the site name and the stage', async () => {
    const h = harness();
    await h.list.execute({});
    expect(h.repo.list).toHaveBeenCalledWith({ siteId: 'site-prod', limit: 10 });
    expect(h.lists).toEqual([{ site: 'Bonanno Rappresentanze (prod)', deploys: [REFUSED, COMPLETED] }]);

    await h.list.execute({ target: 'staging', limit: '1' });
    expect(h.repo.list).toHaveBeenLastCalledWith({ siteId: 'site-prod', limit: 1 });
    expect(h.lists[1].site).toBe('Bonanno Rappresentanze (staging)');
  });

  it('--site-id wins and needs no workspace', async () => {
    const h = harness({ workspace: false });
    await h.list.execute({ siteId: 'site-other' });
    expect(h.lists[0].site).toBe('Bonanno Rappresentanze (site-other)');
    expect(h.repo.list).toHaveBeenCalledWith({ siteId: 'site-other', limit: 10 });
  });

  it('an empty list is not an error', async () => {
    const h = harness({ list: async () => [] });
    await h.list.execute({});
    expect(h.lists[0].deploys).toEqual([]);
  });

  it('fails with a UserError for every failure of Surfaces', async () => {
    expect(await userErrorOf(harness({ workspace: false }).list.execute({}))).toBe(
      'No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.',
    );
    for (const limit of ['0', '51', 'abc', '']) {
      expect(await userErrorOf(harness().list.execute({ limit }))).toBe('limit must be an integer from 1 to 50.');
    }
    expect(await userErrorOf(harness({ siteFound: false }).list.execute({ siteId: 'nope' }))).toBe("Site 'nope' not found");
    expect(await userErrorOf(harness({
      list: async () => { throw new WaldeConfigurationError('This platform version cannot list the deploys of a site.'); },
    }).list.execute({}))).toBe('This platform version cannot list the deploys of a site.');
  });
});

describe('walde cloud deploy status', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads the latest deploy without an id', async () => {
    const h = harness();
    await h.status.execute({});
    expect(h.repo.list).toHaveBeenCalledWith({ siteId: 'site-prod', limit: 1 });
    expect(h.statuses).toEqual([{ site: 'Bonanno Rappresentanze (prod)', deploy: REFUSED }]);
  });

  it('reads one deploy by its id, whatever its state', async () => {
    for (const state of ['pending', 'completed', 'refused', 'failed'] as const) {
      const h = harness({ status: async ({ deployId }) => ({ deployId, state, requestedAt: '2026-12-16T09:58:03.118Z' }) });
      await h.status.execute({ deployId: COMPLETED.deployId });
      expect(h.repo.status).toHaveBeenCalledWith({ siteId: 'site-prod', deployId: COMPLETED.deployId });
      expect(h.statuses[0].deploy.state).toBe(state);
    }
  });

  it('fails with a UserError for every failure of Surfaces', async () => {
    expect(await userErrorOf(harness({ list: async () => [] }).status.execute({}))).toBe('This site has no cloud code deploys yet.');
    expect(await userErrorOf(harness({
      status: async () => { throw new WaldeValidationError('Cloud code deploy not found'); },
    }).status.execute({ deployId: 'not-a-deploy-id' }))).toBe('Cloud code deploy not found');
    expect(await userErrorOf(harness({
      status: async ({ deployId }) => ({ deployId, state: 'unconfirmed' }),
    }).status.execute({ deployId: COMPLETED.deployId }))).toBe('This platform version cannot report the outcome of a cloud code deploy.');
    expect(await userErrorOf(harness({ siteFound: false }).status.execute({ siteId: 'nope' }))).toBe("Site 'nope' not found");
    expect(await userErrorOf(harness({ workspace: false }).status.execute({}))).toContain('No workspace detected');
  });
});
