import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, WaldeGithubError, err, ok } from '@walde.ai/sdk';
import type {
  CredentialsProvider,
  GitHubAuthorization,
  GitHubConnection,
  GitHubInstallation,
  S3ClientFactory,
  WaldeAdmin,
  WaldeAdminConfigData,
  WaldeError,
} from '@walde.ai/sdk';

import { CommandGitHubConnect } from '@/cli/domain/interactors/github/command-github-connect';
import { CommandGitHubDisconnect } from '@/cli/domain/interactors/github/command-github-disconnect';
import { CommandGitHubReplace } from '@/cli/domain/interactors/github/command-github-replace';
import { CommandGitHubStatus } from '@/cli/domain/interactors/github/command-github-status';
import { CommandGitHubSync } from '@/cli/domain/interactors/github/command-github-sync';
import {
  GitHubCommandDependencies,
  GitHubCommandFailure,
  installationSettingsUrl,
  repositorySlug,
} from '@/cli/domain/interactors/github/github-command-context';
import { Config } from '@/cli/domain/entities/Config';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';
import type { IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

/**
 * The `walde github` interactors (spec issues/2026-12-18-github-integration,
 * spec-02) over a fake admin client and a clock that advances on every
 * sleep, so the waits of ten and five minutes run at once.
 */

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test', wsEndpoint: 'wss://ws.walde.test', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory,
};

const INSTALL_URL = 'https://github.com/apps/walde/installations/new?state=s';
const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize?state=s';
const USER: GitHubInstallation = { installationId: '58120394', account: 'alessandro-maggio', accountType: 'user', repositorySelection: 'all', projectIds: [] };
const ORG: GitHubInstallation = { installationId: '77001', account: 'bonanno', accountType: 'organization', repositorySelection: 'selected', projectIds: [] };
const NOW = Date.parse('2026-12-18T10:00:00.000Z');

function connection(state: GitHubConnection['state'], extra: Partial<GitHubConnection> = {}): GitHubConnection {
  return {
    state,
    repository: { fullName: 'alessandro-maggio/bonanno-rappresentanze', url: 'https://github.com/alessandro-maggio/bonanno-rappresentanze', private: true },
    branch: 'walde',
    lastSync: null,
    conflict: null,
    installationId: USER.installationId,
    ...extra,
  };
}

/** Answers its values in order, then repeats the last one. */
function sequence<T>(values: readonly T[]): () => T {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)] as T;
}

interface Fake {
  installations: readonly GitHubInstallation[][];
  authorization: readonly (GitHubAuthorization | null)[];
  /** The answers of `project().github().get()`, in order. */
  connections: readonly (GitHubConnection | null)[];
  connect: () => ReturnType<typeof ok> | ReturnType<typeof err>;
  repositories: readonly { fullName: string; private: boolean; defaultBranch: string }[];
}

function install(fake: Partial<Fake>) {
  const full: Fake = {
    installations: [[USER]],
    authorization: [{ login: 'alessandro-maggio', expiresAt: '2026-12-18T18:00:00.000Z' }],
    connections: [null, connection('syncing'), connection('synced')],
    connect: () => ok(connection('syncing')),
    repositories: [{ fullName: 'bonanno/site', private: true, defaultBranch: 'main' }],
    ...fake,
  };
  const nextInstallations = sequence(full.installations);
  const nextAuthorization = sequence(full.authorization);
  const nextConnection = sequence(full.connections);
  const calls = {
    connect: vi.fn((_input: unknown) => ({ resolve: async () => full.connect() })),
    sync: vi.fn(() => ({ resolve: async () => ok(connection('syncing')) as unknown })),
    replaceBranch: vi.fn(() => ({ resolve: async () => ok(connection('syncing')) as unknown })),
    disconnect: vi.fn(() => ({ resolve: async () => ok(undefined) as unknown })),
    installUrl: vi.fn((_params: unknown) => ({ resolve: async () => ok({ url: INSTALL_URL }) })),
    authorizeUrl: vi.fn((_params: unknown) => ({ resolve: async () => ok({ url: AUTHORIZE_URL }) })),
    listInstallations: vi.fn(() => ({ resolve: async () => ok(nextInstallations()) })),
    getAuthorization: vi.fn(() => ({ resolve: async () => ok(nextAuthorization()) })),
    getConnection: vi.fn(() => ({ resolve: async () => ok(nextConnection()) })),
  };
  const projectGitHub = {
    get: calls.getConnection, connect: calls.connect, sync: calls.sync, replaceBranch: calls.replaceBranch, disconnect: calls.disconnect,
  };
  const project = {
    get: () => ({ resolve: async () => ok({ name: 'Bonanno Rappresentanze', stages: [{ name: 'prod', siteId: 's1' }] }) }),
    github: () => projectGitHub,
  };
  const github = {
    installUrl: calls.installUrl,
    authorizeUrl: calls.authorizeUrl,
    installations: () => ({ list: calls.listInstallations }),
    authorization: () => ({ get: calls.getAuthorization }),
    installation: () => ({ repositories: () => ({ list: () => ({ resolve: async () => ok(full.repositories) }) }) }),
  };
  vi.mocked(MakeWaldeAdmin).mockReturnValue({ project: () => project, github: () => github } as unknown as WaldeAdmin);
  return calls;
}

function clock(): IWaitClock & { sleeps: number[] } {
  let now = NOW;
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => now,
    sleep: async (ms: number) => { sleeps.push(ms); now += ms; },
  };
}

type FakePresenter = { [K in keyof IGitHubPresenter]: ReturnType<typeof vi.fn> };

function presenter(answers: Partial<Record<'account' | 'kind' | 'name' | 'existing' | 'visibility' | 'branch' | 'typed', string>> & { terminal?: boolean; confirm?: boolean } = {}): FakePresenter {
  return {
    hasTerminal: vi.fn(() => answers.terminal ?? true),
    presentProject: vi.fn(), presentInstallUrl: vi.fn(), presentAuthorizeUrl: vi.fn(), presentWaiting: vi.fn(),
    presentInstalled: vi.fn(), presentAuthorized: vi.fn(), presentWaitTimedOut: vi.fn(),
    askAccount: vi.fn(async () => answers.account ?? USER.account),
    askRepositoryKind: vi.fn(async () => answers.kind ?? 'new'),
    askName: vi.fn(async (suggested: string) => answers.name ?? suggested),
    askExistingRepository: vi.fn(async () => answers.existing ?? 'bonanno/site'),
    askVisibility: vi.fn(async () => answers.visibility ?? 'private'),
    askBranch: vi.fn(async (suggested: string) => answers.branch ?? suggested),
    presentCreating: vi.fn(), presentConnecting: vi.fn(), presentStepDone: vi.fn(), presentSyncStep: vi.fn(), presentSyncWait: vi.fn(),
    presentConnected: vi.fn(), presentStatus: vi.fn(), presentStatusJson: vi.fn(), presentReplaceWarning: vi.fn(),
    askBranchConfirmation: vi.fn(async () => answers.typed ?? 'walde'),
    confirmDisconnect: vi.fn(async () => answers.confirm ?? true),
    presentDisconnected: vi.fn(), presentDisconnectCancelled: vi.fn(), presentFailure: vi.fn(), presentError: vi.fn(),
  };
}

function deps(waitClock: IWaitClock = clock()): GitHubCommandDependencies {
  return {
    credentialsProvider: {} as CredentialsProvider,
    configLoader: { execute: vi.fn(async () => new Config(SETTINGS)) } as unknown as ILoadConfig,
    workspaceLookup: { findWorkspace: async () => ({ projectId: 'p-1' }) },
    clock: waitClock,
  };
}

async function failureOf(run: Promise<void>): Promise<unknown> {
  const caught = await run.catch((error: unknown) => error);
  expect(caught).toBeInstanceOf(GitHubCommandFailure);
  return (caught as GitHubCommandFailure).failure;
}

const refused = (reason: WaldeGithubError['reason']): WaldeError => new WaldeGithubError(reason, `Refused: ${reason}.`);

beforeEach(() => {
  vi.mocked(MakeWaldeAdmin).mockReset();
});

describe('walde github connect', () => {
  it('asks the prompts, creates the repository, waits for the first sync and prints the URL', async () => {
    const calls = install({});
    const p = presenter();
    await new CommandGitHubConnect(deps(), p as never).execute({ project: 'p-1' });

    expect(p.presentProject).toHaveBeenCalledWith('Bonanno Rappresentanze');
    expect(p.askAccount).toHaveBeenCalledWith([USER.account]);
    expect(p.askName).toHaveBeenCalledWith('bonanno-rappresentanze');
    expect(calls.connect).toHaveBeenCalledWith({
      installationId: USER.installationId,
      repository: { create: { name: 'bonanno-rappresentanze', private: true } },
      branch: 'walde',
    });
    expect(p.presentCreating).toHaveBeenCalledWith('alessandro-maggio/bonanno-rappresentanze');
    expect(p.presentStepDone).toHaveBeenCalled();
    expect(p.presentSyncStep).toHaveBeenCalledWith({ kind: 'connect', branch: 'walde' });
    expect(p.presentSyncWait).toHaveBeenCalledWith({ kind: 'settled', connection: connection('synced') }, null);
    expect(p.presentConnected).toHaveBeenCalledWith('https://github.com/alessandro-maggio/bonanno-rappresentanze');
    expect(calls.installUrl).not.toHaveBeenCalled();
  });

  it('connects an existing repository picked from the installation\'s list', async () => {
    const calls = install({ installations: [[USER, ORG]] });
    const p = presenter({ account: 'bonanno', kind: 'existing', branch: 'website' });
    await new CommandGitHubConnect(deps(), p as never).execute({ project: 'p-1' });
    expect(p.askExistingRepository).toHaveBeenCalledWith(['bonanno/site']);
    expect(calls.connect).toHaveBeenCalledWith({ installationId: ORG.installationId, repository: { existing: 'bonanno/site' }, branch: 'website' });
    expect(p.presentConnecting).toHaveBeenCalledWith('bonanno/site');
  });

  it('with --create or --repo asks nothing; --public makes the repository public and --branch names the branch', async () => {
    const calls = install({ installations: [[ORG]] });
    const p = presenter({ terminal: false });
    await new CommandGitHubConnect(deps(), p as never).execute({ project: 'p-1', create: 'site', public: true, branch: 'main-mirror' });
    expect(calls.connect).toHaveBeenCalledWith({ installationId: ORG.installationId, repository: { create: { name: 'site', private: false } }, branch: 'main-mirror' });
    expect(p.presentProject).not.toHaveBeenCalled();
    expect(p.askAccount).not.toHaveBeenCalled();
    // An organization repository needs no user authorization.
    expect(calls.getAuthorization).not.toHaveBeenCalled();
  });

  it('refuses without a terminal to answer the prompts, before reading anything', async () => {
    install({});
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter({ terminal: false }) as never).execute({ project: 'p-1' })))
      .toEqual({ kind: 'no-terminal-prompts' });
    expect(MakeWaldeAdmin).not.toHaveBeenCalled();
  });

  it('refuses --create with --repo, and a connected project before the browser step', async () => {
    install({});
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter() as never).execute({ create: 'a', repo: 'b/c' })))
      .toEqual({ kind: 'create-and-repo' });
    const calls = install({ connections: [connection('synced')], installations: [[]] });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter() as never).execute({ project: 'p-1', repo: 'bonanno/site' })))
      .toEqual({ kind: 'already-connected', projectName: 'Bonanno Rappresentanze', fullName: 'alessandro-maggio/bonanno-rappresentanze' });
    expect(calls.installUrl).not.toHaveBeenCalled();
  });

  it('needs --account without prompts when there are several installations, and refuses an account it does not know', async () => {
    install({ installations: [[USER, ORG]] });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter({ terminal: false }) as never).execute({ project: 'p-1', create: 'x' })))
      .toEqual({ kind: 'account-required', accounts: ['alessandro-maggio', 'bonanno'] });
    install({ installations: [[USER, ORG]] });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter({ terminal: false }) as never).execute({ project: 'p-1', create: 'x', account: 'nobody' })))
      .toEqual({ kind: 'account-not-found', account: 'nobody', accounts: ['alessandro-maggio', 'bonanno'] });
  });

  it('without an installation prints the install URL, polls every 3 seconds, and goes on with the new installation', async () => {
    const calls = install({ installations: [[], [], [], [USER]] });
    const waitClock = clock();
    const p = presenter();
    await new CommandGitHubConnect(deps(waitClock), p as never).execute({ project: 'p-1' });
    expect(calls.installUrl).toHaveBeenCalledWith({ returnTo: 'cli' });
    expect(p.presentInstallUrl).toHaveBeenCalledWith(INSTALL_URL);
    expect(p.presentWaiting).toHaveBeenCalled();
    expect(p.presentInstalled).toHaveBeenCalledWith('alessandro-maggio');
    expect(waitClock.sleeps.slice(0, 2)).toEqual([3_000, 3_000]);
    expect(p.presentConnected).toHaveBeenCalled();
  });

  it('without a terminal prints the install URL and refuses to wait', async () => {
    install({ installations: [[]] });
    const p = presenter({ terminal: false });
    expect(await failureOf(new CommandGitHubConnect(deps(), p as never).execute({ project: 'p-1', create: 'x' })))
      .toEqual({ kind: 'no-terminal-install' });
    expect(p.presentInstallUrl).toHaveBeenCalledWith(INSTALL_URL);
  });

  it('stops waiting for the install after 10 minutes', async () => {
    const calls = install({ installations: [[]] });
    const waitClock = clock();
    const p = presenter();
    await new CommandGitHubConnect(deps(waitClock), p as never).execute({ project: 'p-1' });
    expect(p.presentWaitTimedOut).toHaveBeenCalled();
    expect(waitClock.now() - NOW).toBeLessThanOrEqual(10 * 60_000);
    expect(waitClock.now() - NOW).toBeGreaterThan(10 * 60_000 - 3_000);
    expect(calls.connect).not.toHaveBeenCalled();
  });

  it('a personal repository without a live authorization prints the authorize URL and waits for it first', async () => {
    const calls = install({ authorization: [null, null, { login: 'alessandro-maggio', expiresAt: '2026-12-18T18:00:00.000Z' }] });
    const p = presenter({ terminal: true });
    await new CommandGitHubConnect(deps(), p as never).execute({ project: 'p-1', create: 'bonanno-rappresentanze' });
    expect(calls.authorizeUrl).toHaveBeenCalledWith({ returnTo: 'cli' });
    expect(p.presentAuthorizeUrl).toHaveBeenCalledWith(AUTHORIZE_URL);
    expect(p.presentAuthorized).toHaveBeenCalledWith('alessandro-maggio');
    expect(p.presentAuthorized.mock.invocationCallOrder[0]).toBeLessThan(p.presentCreating.mock.invocationCallOrder[0]!);
    expect(calls.connect).toHaveBeenCalled();
  });

  it('treats an expired authorization as none', async () => {
    const calls = install({ authorization: [{ login: 'a', expiresAt: '2026-12-18T09:00:00.000Z' }, { login: 'a', expiresAt: '2026-12-18T19:00:00.000Z' }] });
    await new CommandGitHubConnect(deps(), presenter() as never).execute({ project: 'p-1', create: 'x' });
    expect(calls.authorizeUrl).toHaveBeenCalled();
  });

  it('words the refusals of connect: branch-exists, repository-exists, and no-access with the settings URL of the account', async () => {
    install({ installations: [[ORG]], connect: () => err(refused('branch-exists')) });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter() as never).execute({ project: 'p-1', repo: 'bonanno/site', branch: 'website' })))
      .toEqual({ kind: 'branch-exists', branch: 'website', fullName: 'bonanno/site' });

    install({ connect: () => err(refused('repository-exists')) });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter() as never).execute({ project: 'p-1', create: 'bonanno-rappresentanze' })))
      .toEqual({ kind: 'repository-exists', fullName: 'alessandro-maggio/bonanno-rappresentanze' });

    install({ connect: () => err(refused('no-access')) });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter() as never).execute({ project: 'p-1', repo: 'bonanno/private-thing' })))
      .toEqual({ kind: 'no-access', fullName: 'bonanno/private-thing', settingsUrl: 'https://github.com/settings/installations/58120394' });

    install({ installations: [[ORG]], connect: () => err(refused('no-access')) });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter() as never).execute({ project: 'p-1', repo: 'bonanno/private-thing' })))
      .toEqual({ kind: 'no-access', fullName: 'bonanno/private-thing', settingsUrl: 'https://github.com/organizations/bonanno/settings/installations/77001' });

    install({ connect: () => err(refused('invalid-branch')) });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter() as never).execute({ project: 'p-1', repo: 'a/b', branch: 'x..y' })))
      .toEqual({ kind: 'refused', message: 'Refused: invalid-branch.' });
  });

  it('answers already-connected from a connect that lost the race with the connection that won', async () => {
    install({ connections: [null, connection('synced')], connect: () => err(refused('already-connected')) });
    expect(await failureOf(new CommandGitHubConnect(deps(), presenter() as never).execute({ project: 'p-1', repo: 'bonanno/site' })))
      .toEqual({ kind: 'already-connected', projectName: 'Bonanno Rappresentanze', fullName: 'alessandro-maggio/bonanno-rappresentanze' });
  });

  it('prints still running after 5 minutes of syncing, without the Connected line', async () => {
    install({ connections: [null, connection('syncing')] });
    const waitClock = clock();
    const p = presenter();
    await new CommandGitHubConnect(deps(waitClock), p as never).execute({ project: 'p-1', create: 'x' });
    expect(p.presentSyncWait).toHaveBeenCalledWith({ kind: 'still-running' }, null);
    expect(p.presentConnected).not.toHaveBeenCalled();
    expect(waitClock.now() - NOW).toBeLessThanOrEqual(5 * 60_000);
  });
});

describe('walde github status', () => {
  it('prints the connection, the reconnect URL of a no-access one, and --json', async () => {
    install({ connections: [connection('synced')] });
    const synced = presenter();
    await new CommandGitHubStatus(deps(), synced as never).execute({ project: 'p-1' });
    expect(synced.presentStatus).toHaveBeenCalledWith(connection('synced'), null);

    const calls = install({ connections: [connection('no-access')] });
    const noAccess = presenter();
    await new CommandGitHubStatus(deps(), noAccess as never).execute({ project: 'p-1' });
    expect(noAccess.presentStatus).toHaveBeenCalledWith(connection('no-access'), INSTALL_URL);
    expect(calls.installUrl).toHaveBeenCalledWith({ returnTo: 'cli' });

    install({ connections: [null] });
    const json = presenter();
    await new CommandGitHubStatus(deps(), json as never).execute({ project: 'p-1', json: true });
    expect(json.presentStatusJson).toHaveBeenCalledWith(null);
  });
});

describe('walde github sync, replace and disconnect', () => {
  it('sync starts a sync and waits for it, and words not-connected', async () => {
    const calls = install({ connections: [connection('syncing'), connection('synced')] });
    const p = presenter();
    await new CommandGitHubSync(deps(), p as never).execute({ project: 'p-1' });
    expect(calls.sync).toHaveBeenCalled();
    expect(p.presentSyncStep).toHaveBeenCalledWith({ kind: 'sync', branch: 'walde' });
    expect(p.presentSyncWait).toHaveBeenCalledWith({ kind: 'settled', connection: connection('synced') }, null);

    const failing = install({});
    failing.sync.mockReturnValueOnce({ resolve: async () => err(refused('not-connected')) });
    expect(await failureOf(new CommandGitHubSync(deps(), presenter() as never).execute({ project: 'p-1' })))
      .toEqual({ kind: 'not-connected', projectName: 'Bonanno Rappresentanze' });
  });

  it('replace asks for the branch name unless --confirm, and refuses a name that does not match', async () => {
    const calls = install({ connections: [connection('synced'), connection('syncing'), connection('synced')] });
    const p = presenter();
    await new CommandGitHubReplace(deps(), p as never).execute({ project: 'p-1' });
    expect(p.presentReplaceWarning).toHaveBeenCalledWith('walde');
    expect(calls.replaceBranch).toHaveBeenCalled();
    expect(p.presentSyncStep).toHaveBeenCalledWith({ kind: 'replace' });

    const mismatch = install({ connections: [connection('synced')] });
    expect(await failureOf(new CommandGitHubReplace(deps(), presenter({ typed: 'main' }) as never).execute({ project: 'p-1' })))
      .toEqual({ kind: 'name-mismatch' });
    expect(mismatch.replaceBranch).not.toHaveBeenCalled();

    install({ connections: [connection('synced')] });
    const confirmed = presenter();
    await new CommandGitHubReplace(deps(), confirmed as never).execute({ project: 'p-1', confirm: true });
    expect(confirmed.askBranchConfirmation).not.toHaveBeenCalled();

    install({ connections: [null] });
    expect(await failureOf(new CommandGitHubReplace(deps(), presenter() as never).execute({ project: 'p-1' })))
      .toEqual({ kind: 'not-connected', projectName: 'Bonanno Rappresentanze' });
  });

  it('disconnect asks first unless --confirm, and a declined prompt changes nothing', async () => {
    const calls = install({ connections: [connection('synced')] });
    const declined = presenter({ confirm: false });
    await new CommandGitHubDisconnect(deps(), declined as never).execute({ project: 'p-1' });
    expect(declined.confirmDisconnect).toHaveBeenCalledWith('alessandro-maggio/bonanno-rappresentanze');
    expect(declined.presentDisconnectCancelled).toHaveBeenCalled();
    expect(calls.disconnect).not.toHaveBeenCalled();

    const confirmed = install({ connections: [connection('synced')] });
    const p = presenter();
    await new CommandGitHubDisconnect(deps(), p as never).execute({ project: 'p-1', confirm: true });
    expect(p.confirmDisconnect).not.toHaveBeenCalled();
    expect(confirmed.disconnect).toHaveBeenCalled();
    expect(p.presentDisconnected).toHaveBeenCalled();
  });
});

describe('helpers', () => {
  it('builds the settings URL of a personal account and of an organization', () => {
    expect(installationSettingsUrl(USER)).toBe('https://github.com/settings/installations/58120394');
    expect(installationSettingsUrl(ORG)).toBe('https://github.com/organizations/bonanno/settings/installations/77001');
  });

  it('suggests a repository name from the project name', () => {
    expect(repositorySlug('Bonanno Rappresentanze')).toBe('bonanno-rappresentanze');
    expect(repositorySlug('  Café & Co. ')).toBe('caf-co.');
    expect(repositorySlug('x'.repeat(120))).toHaveLength(100);
  });
});
