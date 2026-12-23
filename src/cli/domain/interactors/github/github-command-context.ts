import { WaldeGithubError } from '@walde.ai/sdk';
import type { GitHubConnection, GitHubInstallation, Result, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { DeployProjectContext, DeployProjectDependencies } from '@/cli/domain/interactors/deploy-project-context';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';
import type { GitHubFailure, GitHubSyncStep, GitHubSyncWait, IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';

/** What every `walde github` interactor needs: the project resolution of `walde deploy` and a clock to wait on. */
export interface GitHubCommandDependencies extends DeployProjectDependencies {
  readonly clock: IWaitClock;
}

/** The branch a connect mirrors to when the user names none (spec: `GITHUB_DEFAULT_BRANCH`). */
export const GITHUB_DEFAULT_BRANCH = 'walde';
/** The `returnTo` of every URL the CLI asks for: the hub then shows the project's GitHub page. */
export const GITHUB_CLI_RETURN_TO = 'cli';
/** How often a wait polls. */
export const GITHUB_POLL_INTERVAL_MS = 3_000;
/** How long the CLI waits for an install or an authorization. */
export const GITHUB_BROWSER_WAIT_MS = 10 * 60_000;
/** How long the CLI waits for a sync to end. */
export const GITHUB_SYNC_WAIT_MS = 5 * 60_000;

/** A `walde github` command stopped for a reason the presenter words. */
export class GitHubCommandFailure extends UserError {
  constructor(public readonly failure: GitHubFailure) {
    super(`walde github: ${failure.kind}`);
  }
}

/** A step's value, or its `WaldeError` thrown for the runner to print. */
export function unwrapGitHub<T>(result: Result<T, WaldeError>): T {
  if (result.isErr()) {
    throw result.unwrapErr();
  }
  return result.unwrap();
}

/**
 * The installation's settings page on GitHub, where its owner gives it
 * access to more repositories: under `settings/` for a personal account,
 * under the organization's settings for an organization.
 */
export function installationSettingsUrl(installation: GitHubInstallation): string {
  switch (installation.accountType) {
    case 'user':
      return `https://github.com/settings/installations/${installation.installationId}`;
    case 'organization':
      return `https://github.com/organizations/${installation.account}/settings/installations/${installation.installationId}`;
    default:
      throw new UserError(`Unknown GitHub account type: ${String((installation as { accountType: unknown }).accountType)}`);
  }
}

/** A repository name from a project name: lower case, runs of other characters as one `-`, at most 100 characters. */
export function repositorySlug(projectName: string): string {
  return projectName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

/** Polls `read` every three seconds until it answers a value, or answers `null` once `timeoutMs` has passed. */
async function pollUntil<T>(clock: IWaitClock, timeoutMs: number, read: () => Promise<T | null>): Promise<T | null> {
  const deadline = clock.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== null) {
      return value;
    }
    if (clock.now() + GITHUB_POLL_INTERVAL_MS > deadline) {
      return null;
    }
    await clock.sleep(GITHUB_POLL_INTERVAL_MS);
  }
}

/**
 * Waits for the tenant's first installation, after the install URL was
 * printed: every three seconds for up to ten minutes. Answers it, or `null`
 * when the wait timed out.
 */
export class WaitForGitHubInstallation {
  constructor(private readonly clock: IWaitClock) {}

  async execute(context: DeployProjectContext): Promise<GitHubInstallation | null> {
    return await pollUntil(this.clock, GITHUB_BROWSER_WAIT_MS, async () => {
      const installations = unwrapGitHub(await context.walde.github().installations().list().resolve());
      return installations[0] ?? null;
    });
  }
}

/**
 * Waits for the caller's live GitHub authorization, after the authorize URL
 * was printed: every three seconds for up to ten minutes. Answers its login,
 * or `null` when the wait timed out.
 */
export class WaitForGitHubAuthorization {
  constructor(private readonly clock: IWaitClock) {}

  async execute(context: DeployProjectContext): Promise<string | null> {
    return await pollUntil(this.clock, GITHUB_BROWSER_WAIT_MS, async () => {
      const authorization = unwrapGitHub(await context.walde.github().authorization().get().resolve());
      return authorization !== null && Date.parse(authorization.expiresAt) > this.clock.now() ? authorization.login : null;
    });
  }
}

/**
 * Prints a sync step, waits for the sync to end (every three seconds for up
 * to five minutes), and prints how it ended. A connection that disappears
 * meanwhile is `not-connected`.
 */
export class RunGitHubSyncStep {
  constructor(
    private readonly clock: IWaitClock,
    private readonly presenter: IGitHubPresenter,
  ) {}

  async execute(input: { context: DeployProjectContext; step: GitHubSyncStep }): Promise<GitHubSyncWait> {
    const { context } = input;
    this.presenter.presentSyncStep(input.step);
    const settled = await pollUntil(this.clock, GITHUB_SYNC_WAIT_MS, async () => {
      const connection = unwrapGitHub(await context.walde.project({ id: context.projectId }).github().get().resolve());
      if (connection === null) {
        throw new GitHubCommandFailure({ kind: 'not-connected', projectName: context.projectName });
      }
      return connection.state === 'syncing' ? null : connection;
    });
    const wait: GitHubSyncWait = settled === null ? { kind: 'still-running' } : { kind: 'settled', connection: settled };
    this.presenter.presentSyncWait(wait, settled === null ? null : await reconnectUrlFor(context, settled));
    return wait;
  }
}

/** The install URL that reconnects a connection in `no-access`; `null` in any other state. */
export async function reconnectUrlFor(context: DeployProjectContext, connection: GitHubConnection): Promise<string | null> {
  if (connection.state !== 'no-access') {
    return null;
  }
  return unwrapGitHub(await context.walde.github().installUrl({ returnTo: GITHUB_CLI_RETURN_TO }).resolve()).url;
}

/** A `github/not-connected` refusal as the CLI words it; any other error as it is. */
export function notConnectedOr(error: WaldeError, context: DeployProjectContext): Error {
  if (error instanceof WaldeGithubError && error.reason === 'not-connected') {
    return new GitHubCommandFailure({ kind: 'not-connected', projectName: context.projectName });
  }
  return error;
}

/** Reads the project's connection, refusing when there is none. */
export async function requireConnection(context: DeployProjectContext): Promise<GitHubConnection> {
  const connection = unwrapGitHub(await context.walde.project({ id: context.projectId }).github().get().resolve());
  if (connection === null) {
    throw new GitHubCommandFailure({ kind: 'not-connected', projectName: context.projectName });
  }
  return connection;
}
