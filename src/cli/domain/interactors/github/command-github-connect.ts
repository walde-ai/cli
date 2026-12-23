import { WaldeGithubError } from '@walde.ai/sdk';
import type { GitHubConnectInput, GitHubInstallation, GitHubRepositoryChoice, WaldeError } from '@walde.ai/sdk';

import { DeployProjectContext, resolveDeployProject } from '@/cli/domain/interactors/deploy-project-context';
import type { IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';

import {
  GITHUB_CLI_RETURN_TO,
  GITHUB_DEFAULT_BRANCH,
  GitHubCommandDependencies,
  GitHubCommandFailure,
  RunGitHubSyncStep,
  WaitForGitHubAuthorization,
  WaitForGitHubInstallation,
  installationSettingsUrl,
  repositorySlug,
  unwrapGitHub,
} from './github-command-context';

export interface CommandGitHubConnectOptions {
  readonly project?: string;
  /** Creates a repository of this name; with `repo`, the command asks nothing. */
  readonly create?: string;
  /** Connects an existing `owner/name`. */
  readonly repo?: string;
  readonly branch?: string;
  /** Creates the repository public; private otherwise. */
  readonly public?: boolean;
  /** The login of the installation to use; required without a prompt when the tenant has several. */
  readonly account?: string;
}

/** What the prompts or the flags chose. */
interface ConnectChoice {
  readonly repository: GitHubRepositoryChoice;
  readonly branch: string;
}

/**
 * `walde github connect`: connects the project to a branch of a new or an
 * existing GitHub repository. Without an installation it prints the install
 * URL and waits for it; a personal repository without a live authorization
 * prints the authorize URL and waits for it. Then it connects, waits for the
 * first sync, and prints the repository's URL. With `--create` or `--repo`
 * it asks nothing.
 */
export class CommandGitHubConnect {
  constructor(
    private readonly deps: GitHubCommandDependencies,
    private readonly presenter: IGitHubPresenter,
  ) {}

  async execute(options: CommandGitHubConnectOptions): Promise<void> {
    if (options.create !== undefined && options.repo !== undefined) {
      throw new GitHubCommandFailure({ kind: 'create-and-repo' });
    }
    const prompting = options.create === undefined && options.repo === undefined;
    if (prompting && !this.presenter.hasTerminal()) {
      throw new GitHubCommandFailure({ kind: 'no-terminal-prompts' });
    }
    const context = await resolveDeployProject(this.deps, options.project);
    const current = unwrapGitHub(await context.walde.project({ id: context.projectId }).github().get().resolve());
    if (current !== null) {
      throw new GitHubCommandFailure({ kind: 'already-connected', projectName: context.projectName, fullName: current.repository.fullName });
    }
    if (prompting) {
      this.presenter.presentProject(context.projectName);
    }

    const installations = await this.installations(context);
    if (installations === null) {
      return;
    }
    const installation = await this.chooseInstallation(installations, options, prompting);
    const choice = prompting
      ? await this.ask(context, installation, options)
      : this.fromFlags(options);

    if ('create' in choice.repository && installation.accountType === 'user') {
      const authorized = await this.ensureAuthorization(context);
      if (!authorized) {
        return;
      }
    }

    const input: GitHubConnectInput = { installationId: installation.installationId, repository: choice.repository, branch: choice.branch };
    const fullName = 'create' in choice.repository
      ? `${installation.account}/${choice.repository.create.name}`
      : choice.repository.existing;
    if ('create' in choice.repository) {
      this.presenter.presentCreating(fullName);
    } else {
      this.presenter.presentConnecting(fullName);
    }
    const connected = await context.walde.project({ id: context.projectId }).github().connect(input).resolve();
    if (connected.isErr()) {
      throw await this.refusal(connected.unwrapErr(), { context, installation, fullName, branch: choice.branch });
    }
    this.presenter.presentStepDone();

    const wait = await new RunGitHubSyncStep(this.deps.clock, this.presenter)
      .execute({ context, step: { kind: 'connect', branch: choice.branch } });
    if (wait.kind === 'settled' && wait.connection.state === 'synced') {
      this.presenter.presentConnected(wait.connection.repository.url);
    }
  }

  /**
   * The tenant's installations. With none, prints the install URL and waits
   * for one; answers `null` when the wait timed out.
   */
  private async installations(context: DeployProjectContext): Promise<GitHubInstallation[] | null> {
    const listed = unwrapGitHub(await context.walde.github().installations().list().resolve());
    if (listed.length > 0) {
      return listed;
    }
    const { url } = unwrapGitHub(await context.walde.github().installUrl({ returnTo: GITHUB_CLI_RETURN_TO }).resolve());
    this.presenter.presentInstallUrl(url);
    if (!this.presenter.hasTerminal()) {
      throw new GitHubCommandFailure({ kind: 'no-terminal-install' });
    }
    this.presenter.presentWaiting();
    const installed = await new WaitForGitHubInstallation(this.deps.clock).execute(context);
    if (installed === null) {
      this.presenter.presentWaitTimedOut();
      return null;
    }
    this.presenter.presentInstalled(installed.account);
    return unwrapGitHub(await context.walde.github().installations().list().resolve());
  }

  private async chooseInstallation(
    installations: readonly GitHubInstallation[],
    options: CommandGitHubConnectOptions,
    prompting: boolean,
  ): Promise<GitHubInstallation> {
    const accounts = installations.map((installation) => installation.account);
    let account: string;
    if (options.account !== undefined) {
      account = options.account;
    } else if (prompting) {
      account = await this.presenter.askAccount(accounts);
    } else if (installations.length === 1) {
      account = accounts[0]!;
    } else {
      throw new GitHubCommandFailure({ kind: 'account-required', accounts });
    }
    const found = installations.find((installation) => installation.account === account);
    if (found === undefined) {
      throw new GitHubCommandFailure({ kind: 'account-not-found', account, accounts });
    }
    return found;
  }

  private fromFlags(options: CommandGitHubConnectOptions): ConnectChoice {
    const branch = options.branch ?? GITHUB_DEFAULT_BRANCH;
    if (options.create !== undefined) {
      return { repository: { create: { name: options.create, private: options.public !== true } }, branch };
    }
    if (options.repo !== undefined) {
      return { repository: { existing: options.repo }, branch };
    }
    throw new GitHubCommandFailure({ kind: 'no-terminal-prompts' });
  }

  private async ask(context: DeployProjectContext, installation: GitHubInstallation, options: CommandGitHubConnectOptions): Promise<ConnectChoice> {
    const kind = await this.presenter.askRepositoryKind();
    let repository: GitHubRepositoryChoice;
    switch (kind) {
      case 'new': {
        const name = await this.presenter.askName(repositorySlug(context.projectName));
        const visibility = options.public === true ? 'public' : await this.presenter.askVisibility();
        repository = { create: { name, private: visibility === 'private' } };
        break;
      }
      case 'existing': {
        const repositories = unwrapGitHub(await context.walde.github()
          .installation({ installationId: installation.installationId }).repositories().list({ query: '' }).resolve());
        if (repositories.length === 0) {
          throw new GitHubCommandFailure({ kind: 'no-repositories', account: installation.account, settingsUrl: installationSettingsUrl(installation) });
        }
        repository = { existing: await this.presenter.askExistingRepository(repositories.map((listed) => listed.fullName)) };
        break;
      }
      default:
        throw new GitHubCommandFailure({ kind: 'refused', message: `Unknown repository choice: ${String(kind)}` });
    }
    const branch = options.branch ?? await this.presenter.askBranch(GITHUB_DEFAULT_BRANCH);
    return { repository, branch };
  }

  /**
   * Makes sure the caller has a live GitHub authorization, which creating a
   * personal repository needs: prints the authorize URL and waits for it when
   * there is none. Answers `false` when the wait timed out.
   */
  private async ensureAuthorization(context: DeployProjectContext): Promise<boolean> {
    const authorization = unwrapGitHub(await context.walde.github().authorization().get().resolve());
    if (authorization !== null && Date.parse(authorization.expiresAt) > this.deps.clock.now()) {
      return true;
    }
    const { url } = unwrapGitHub(await context.walde.github().authorizeUrl({ returnTo: GITHUB_CLI_RETURN_TO }).resolve());
    this.presenter.presentAuthorizeUrl(url);
    if (!this.presenter.hasTerminal()) {
      throw new GitHubCommandFailure({ kind: 'no-terminal-authorize' });
    }
    this.presenter.presentWaiting();
    const login = await new WaitForGitHubAuthorization(this.deps.clock).execute(context);
    if (login === null) {
      this.presenter.presentWaitTimedOut();
      return false;
    }
    this.presenter.presentAuthorized(login);
    return true;
  }

  /** A connect refusal as the CLI words it. */
  private async refusal(
    error: WaldeError,
    input: { context: DeployProjectContext; installation: GitHubInstallation; fullName: string; branch: string },
  ): Promise<Error> {
    if (!(error instanceof WaldeGithubError)) {
      return error;
    }
    switch (error.reason) {
      case 'branch-exists':
        return new GitHubCommandFailure({ kind: 'branch-exists', branch: input.branch, fullName: input.fullName });
      case 'repository-exists':
        return new GitHubCommandFailure({ kind: 'repository-exists', fullName: input.fullName });
      case 'no-access':
        return new GitHubCommandFailure({ kind: 'no-access', fullName: input.fullName, settingsUrl: installationSettingsUrl(input.installation) });
      case 'already-connected': {
        const current = await input.context.walde.project({ id: input.context.projectId }).github().get().resolve();
        const connection = current.isOk() ? current.unwrap() : null;
        return connection === null
          ? new GitHubCommandFailure({ kind: 'refused', message: error.message })
          : new GitHubCommandFailure({ kind: 'already-connected', projectName: input.context.projectName, fullName: connection.repository.fullName });
      }
      default:
        return new GitHubCommandFailure({ kind: 'refused', message: error.message });
    }
  }
}
