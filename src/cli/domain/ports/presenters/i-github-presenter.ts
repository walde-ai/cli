import type { GitHubConnection } from '@walde.ai/sdk';

/**
 * Why a `walde github` command stopped. The presenter words each one; every
 * failure prints `Error: <sentence>` and exits 1.
 */
export type GitHubFailure =
  | { readonly kind: 'no-terminal-prompts' }
  | { readonly kind: 'no-terminal-install' }
  | { readonly kind: 'no-terminal-authorize' }
  | { readonly kind: 'create-and-repo' }
  | { readonly kind: 'account-required'; readonly accounts: readonly string[] }
  | { readonly kind: 'account-not-found'; readonly account: string; readonly accounts: readonly string[] }
  | { readonly kind: 'no-repositories'; readonly account: string; readonly settingsUrl: string }
  | { readonly kind: 'branch-exists'; readonly branch: string; readonly fullName: string }
  | { readonly kind: 'repository-exists'; readonly fullName: string }
  | { readonly kind: 'no-access'; readonly fullName: string; readonly settingsUrl: string }
  | { readonly kind: 'already-connected'; readonly projectName: string; readonly fullName: string }
  | { readonly kind: 'not-connected'; readonly projectName: string }
  | { readonly kind: 'name-mismatch' }
  /** A refusal the CLI does not reword: the platform's sentence. */
  | { readonly kind: 'refused'; readonly message: string };

/** What the waiting step of a connect, a sync, or a replace saw. */
export type GitHubSyncWait =
  /** The sync ended with the connection in this state (never `syncing`). */
  | { readonly kind: 'settled'; readonly connection: GitHubConnection }
  /** Five minutes passed and the sync still runs. */
  | { readonly kind: 'still-running' };

/** Which line a sync step opens. */
export type GitHubSyncStep =
  | { readonly kind: 'connect'; readonly branch: string }
  | { readonly kind: 'sync'; readonly branch: string }
  | { readonly kind: 'replace' };

/** The answers of the connect prompts. */
export type GitHubRepositoryKind = 'new' | 'existing';
export type GitHubVisibility = 'private' | 'public';

/** Output and prompts of `walde github connect`, `status`, `sync`, `replace` and `disconnect`. */
export interface IGitHubPresenter {
  /** Whether a terminal is attached to stdin, to answer prompts and to wait. */
  hasTerminal(): boolean;
  /** `Project: <name>`, before the prompts. */
  presentProject(projectName: string): void;
  /** `Install the Walde GitHub App in your browser:` and the URL. */
  presentInstallUrl(url: string): void;
  /** `Authorize Walde on GitHub in your browser:` and the URL. */
  presentAuthorizeUrl(url: string): void;
  /** `Waiting for GitHub… `, left open for the outcome. */
  presentWaiting(): void;
  presentInstalled(account: string): void;
  presentAuthorized(login: string): void;
  /** `timed out after 10 minutes. Run walde github connect again.`; exits 1. */
  presentWaitTimedOut(): void;
  askAccount(accounts: readonly string[]): Promise<string>;
  askRepositoryKind(): Promise<GitHubRepositoryKind>;
  askName(suggested: string): Promise<string>;
  askExistingRepository(fullNames: readonly string[]): Promise<string>;
  askVisibility(): Promise<GitHubVisibility>;
  askBranch(suggested: string): Promise<string>;
  /** `Creating <owner/name>… `, left open. */
  presentCreating(fullName: string): void;
  /** `Connecting <owner/name>… `, left open. */
  presentConnecting(fullName: string): void;
  /** `done`, closing the open line. */
  presentStepDone(): void;
  /** `Syncing main → <branch>… `, `Syncing main ⇄ <branch>… ` or `Replacing… `, left open. */
  presentSyncStep(step: GitHubSyncStep): void;
  /** Closes the sync line: `done`, `still running…`, or the state it ended in (which exits 1). */
  presentSyncWait(wait: GitHubSyncWait, reconnectUrl: string | null): void;
  /** `Connected  <url>`. */
  presentConnected(repositoryUrl: string): void;
  /** The status block, or `Not connected`; `reconnectUrl` is set for `no-access`. */
  presentStatus(connection: GitHubConnection | null, reconnectUrl: string | null): void;
  /** `status --json`: the connection on one line, or `null`. */
  presentStatusJson(connection: GitHubConnection | null): void;
  /** `Replace <branch> on GitHub with Walde's main? Changes only on GitHub are lost.` */
  presentReplaceWarning(branch: string): void;
  /** Asks for the branch name; refuses without a terminal, naming `--confirm`. */
  askBranchConfirmation(): Promise<string>;
  /** Asks to disconnect; refuses without a terminal, naming `--confirm`. */
  confirmDisconnect(fullName: string): Promise<boolean>;
  presentDisconnected(): void;
  presentDisconnectCancelled(): void;
  presentFailure(failure: GitHubFailure): void;
  /** `Error: <message>`; exits 1. */
  presentError(error: Error): void;
}
