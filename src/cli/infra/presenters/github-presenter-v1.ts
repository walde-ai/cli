import type { GitHubConnection, GitHubLastSync } from '@walde.ai/sdk';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type {
  GitHubFailure,
  GitHubRepositoryKind,
  GitHubSyncStep,
  GitHubSyncWait,
  GitHubVisibility,
  IGitHubPresenter,
} from '@/cli/domain/ports/presenters/i-github-presenter';

import { CliTheme } from './cli-theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The width the labels of the status block are padded to. */
const STATUS_LABEL_WIDTH = 12;
/** The width the prompt labels are padded to, so the answers line up after `? `. */
const PROMPT_LABEL_WIDTH = 12;

/** The prompt of the replace confirmation. */
export const GITHUB_REPLACE_CONFIRM_QUESTION = 'Type the branch name to confirm:';

/** Colours a part of a line by its meaning. */
export interface GitHubPaint {
  readonly accent: (text: string) => string;
  readonly error: (text: string) => string;
  readonly soft: (text: string) => string;
}

/** The identity paint: the formatters' output without colour, as the specs pin it. */
export const GITHUB_PLAIN: GitHubPaint = { accent: (text) => text, error: (text) => text, soft: (text) => text };

function label(text: string, width: number): string {
  return text.padEnd(width);
}

function statusRow(name: string, value: string): string {
  return `${label(name, STATUS_LABEL_WIDTH)}${value}`;
}

/** `9f3c2a1 Add pricing page hero · 18 Dec 2026, 10:42 UTC`. */
export function formatGitHubLastSync(lastSync: GitHubLastSync): string {
  const at = new Date(lastSync.at);
  const time = Number.isNaN(at.getTime())
    ? lastSync.at
    : `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} ${at.getUTCFullYear()}, ${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')} UTC`;
  return `${lastSync.changeId.slice(0, 7)} ${lastSync.title} · ${time}`;
}

/** The value of the State row: `synced`, `syncing`, or `needs attention: <why>`. */
export function formatGitHubState(connection: GitHubConnection, paint: GitHubPaint): string {
  switch (connection.state) {
    case 'synced':
      return paint.accent('synced');
    case 'syncing':
      return 'syncing';
    case 'conflict':
      return `${paint.error('needs attention')}: changes on GitHub conflict with Walde`;
    case 'no-access':
      return `${paint.error('needs attention')}: Walde can no longer reach this repository`;
    case 'failed':
      return `${paint.error('needs attention')}: Walde couldn't sync with GitHub`;
    default:
      return String((connection as { state: unknown }).state);
  }
}

/**
 * The row that tells what to do in a state that needs attention, or the
 * last sync otherwise; `null` when there is nothing to add.
 */
function followUpRow(connection: GitHubConnection, reconnectUrl: string | null): string | null {
  switch (connection.state) {
    case 'conflict':
      return connection.conflict === null ? null : statusRow('Resolve', connection.conflict.pullRequestUrl);
    case 'no-access':
      return reconnectUrl === null ? null : statusRow('Reconnect', reconnectUrl);
    case 'failed':
      return statusRow('Retry', 'walde github sync');
    case 'synced':
    case 'syncing':
      return connection.lastSync === null ? null : statusRow('Last sync', formatGitHubLastSync(connection.lastSync));
    default:
      return null;
  }
}

/** `walde github status`: the four rows of a connection, or `Not connected`. */
export function formatGitHubStatus(connection: GitHubConnection | null, reconnectUrl: string | null, paint: GitHubPaint): string {
  if (connection === null) {
    return 'Not connected';
  }
  const rows = [
    statusRow('Repository', connection.repository.fullName),
    statusRow('Branch', connection.branch),
    statusRow('State', formatGitHubState(connection, paint)),
  ];
  const followUp = followUpRow(connection, reconnectUrl);
  if (followUp !== null) {
    rows.push(followUp);
  }
  return rows.join('\n');
}

/** `walde github status --json`: the connection on one line, in the order of the spec, or `null`. */
export function formatGitHubStatusJson(connection: GitHubConnection | null): string {
  if (connection === null) {
    return 'null';
  }
  return JSON.stringify({
    state: connection.state,
    repository: { fullName: connection.repository.fullName, url: connection.repository.url, private: connection.repository.private },
    branch: connection.branch,
    lastSync: connection.lastSync === null
      ? null
      : { changeId: connection.lastSync.changeId, title: connection.lastSync.title, direction: connection.lastSync.direction, at: connection.lastSync.at },
    conflict: connection.conflict === null ? null : { pullRequestUrl: connection.conflict.pullRequestUrl },
  });
}

/** The opening of a sync line, left open for its outcome. */
export function formatGitHubSyncStep(step: GitHubSyncStep): string {
  switch (step.kind) {
    case 'connect':
      return `Syncing main → ${step.branch}… `;
    case 'sync':
      return `Syncing main ⇄ ${step.branch}… `;
    case 'replace':
      return 'Replacing… ';
    default:
      throw new Error(`Unknown sync step: ${String((step as { kind: unknown }).kind)}`);
  }
}

/**
 * The end of a sync line: `done`, `still running…`, or the state the sync
 * ended in followed by what to do. `failed` is `true` when the command exits 1.
 */
export function formatGitHubSyncWait(wait: GitHubSyncWait, reconnectUrl: string | null, paint: GitHubPaint): { text: string; failed: boolean } {
  if (wait.kind === 'still-running') {
    return { text: 'still running. Check with walde github status.', failed: false };
  }
  if (wait.connection.state === 'synced') {
    return { text: paint.accent('done'), failed: false };
  }
  const followUp = followUpRow(wait.connection, reconnectUrl);
  const lines = [formatGitHubState(wait.connection, paint)];
  if (followUp !== null) {
    lines.push(followUp);
  }
  return { text: lines.join('\n'), failed: true };
}

/** The sentence after `Error: ` for each way a `walde github` command stops. */
export function formatGitHubFailure(failure: GitHubFailure): string {
  switch (failure.kind) {
    case 'no-terminal-prompts':
      return 'no terminal to answer the prompts. Pass --create <name> or --repo <owner/name>.';
    case 'no-terminal-install':
      return 'no terminal to wait for the install. Install the app, then run walde github connect again.';
    case 'no-terminal-authorize':
      return 'no terminal to wait for the authorization. Authorize Walde, then run walde github connect again.';
    case 'create-and-repo':
      return 'pass either --create <name> or --repo <owner/name>, not both.';
    case 'account-required':
      return `the Walde GitHub App is installed on several accounts. Pass --account <login>: ${failure.accounts.join(', ')}.`;
    case 'account-not-found':
      return `the Walde GitHub App is not installed on ${failure.account}. Installed on: ${failure.accounts.join(', ')}.`;
    case 'no-repositories':
      return `the Walde GitHub App reaches no repository of ${failure.account}. Give it access: ${failure.settingsUrl}`;
    case 'branch-exists':
      return `the branch ${failure.branch} already exists in ${failure.fullName}. Choose a new branch.`;
    case 'repository-exists':
      return `${failure.fullName} already exists. Choose another name or use --repo.`;
    case 'no-access':
      return `the Walde GitHub App cannot reach ${failure.fullName}. Give it access: ${failure.settingsUrl}`;
    case 'already-connected':
      return `${failure.projectName} is already connected to ${failure.fullName}. Run walde github disconnect first.`;
    case 'not-connected':
      return `${failure.projectName} is not connected to GitHub. Run walde github connect.`;
    case 'name-mismatch':
      return 'the branch name does not match.';
    case 'refused':
      return failure.message;
    default:
      return `walde github stopped: ${String((failure as { kind: unknown }).kind)}`;
  }
}

/**
 * The lines of `walde github` (spec issues/2026-12-18-github-integration,
 * spec-02, Surfaces > CLI). Progress goes to stdout, a step left open until
 * its outcome; an error goes to stderr as `Error: <sentence>`, closing an
 * open step first, and sets exit code 1.
 */
export class GitHubPresenterV1 implements IGitHubPresenter {
  private lineOpen = false;

  constructor(
    private readonly prompt: IPromptComponent,
    private readonly stdinIsTerminal: () => boolean,
    private readonly write: (text: string) => void,
    private readonly writeError: (text: string) => void,
  ) {}

  hasTerminal(): boolean {
    return this.stdinIsTerminal();
  }

  presentProject(projectName: string): void {
    this.line(CliTheme.soft(`Project: ${projectName}`));
  }

  presentInstallUrl(url: string): void {
    this.line('Install the Walde GitHub App in your browser:');
    this.line(`  ${url}`);
  }

  presentAuthorizeUrl(url: string): void {
    this.line('Authorize Walde on GitHub in your browser:');
    this.line(`  ${url}`);
  }

  presentWaiting(): void {
    this.open('Waiting for GitHub… ');
  }

  presentInstalled(account: string): void {
    this.line(CliTheme.accent(`installed on ${account}`));
  }

  presentAuthorized(login: string): void {
    this.line(CliTheme.accent(`authorized as ${login}`));
  }

  presentWaitTimedOut(): void {
    this.line('timed out after 10 minutes. Run walde github connect again.');
    process.exitCode = 1;
  }

  async askAccount(accounts: readonly string[]): Promise<string> {
    return await this.prompt.select(label('Account', PROMPT_LABEL_WIDTH), accounts.map((account) => ({ name: account, value: account })), { flag: '--account <login>' });
  }

  async askRepositoryKind(): Promise<GitHubRepositoryKind> {
    const kind = await this.prompt.select(label('Repository', PROMPT_LABEL_WIDTH), [
      { name: 'New', value: 'new' },
      { name: 'Existing', value: 'existing' },
    ], { flag: '--create <name> or --repo <owner/name>' });
    if (kind === 'new' || kind === 'existing') {
      return kind;
    }
    throw new Error(`Unexpected repository choice: ${kind}`);
  }

  async askName(suggested: string): Promise<string> {
    return await this.prompt.text(label('Name', PROMPT_LABEL_WIDTH), { flag: '--create <name>', default: suggested });
  }

  async askExistingRepository(fullNames: readonly string[]): Promise<string> {
    return await this.prompt.select(label('Name', PROMPT_LABEL_WIDTH), fullNames.map((fullName) => ({ name: fullName, value: fullName })), { flag: '--repo <owner/name>' });
  }

  async askVisibility(): Promise<GitHubVisibility> {
    const visibility = await this.prompt.select(label('Visibility', PROMPT_LABEL_WIDTH), [
      { name: 'Private', value: 'private' },
      { name: 'Public', value: 'public' },
    ], { flag: '--public' });
    if (visibility === 'private' || visibility === 'public') {
      return visibility;
    }
    throw new Error(`Unexpected visibility: ${visibility}`);
  }

  async askBranch(suggested: string): Promise<string> {
    return await this.prompt.text(label('Branch', PROMPT_LABEL_WIDTH), { flag: '--branch <name>', default: suggested });
  }

  presentCreating(fullName: string): void {
    this.open(`Creating ${fullName}… `);
  }

  presentConnecting(fullName: string): void {
    this.open(`Connecting ${fullName}… `);
  }

  presentStepDone(): void {
    this.line(CliTheme.accent('done'));
  }

  presentSyncStep(step: GitHubSyncStep): void {
    this.open(formatGitHubSyncStep(step));
  }

  presentSyncWait(wait: GitHubSyncWait, reconnectUrl: string | null): void {
    const { text, failed } = formatGitHubSyncWait(wait, reconnectUrl, CliTheme);
    this.line(text);
    if (failed) {
      process.exitCode = 1;
    }
  }

  presentConnected(repositoryUrl: string): void {
    this.line(`Connected  ${repositoryUrl}`);
  }

  presentStatus(connection: GitHubConnection | null, reconnectUrl: string | null): void {
    this.line(formatGitHubStatus(connection, reconnectUrl, CliTheme));
  }

  presentStatusJson(connection: GitHubConnection | null): void {
    this.line(formatGitHubStatusJson(connection));
  }

  presentReplaceWarning(branch: string): void {
    this.line(`Replace ${branch} on GitHub with Walde's main? Changes only on GitHub are lost.`);
  }

  async askBranchConfirmation(): Promise<string> {
    return await this.prompt.text(GITHUB_REPLACE_CONFIRM_QUESTION, { skipFlag: '--confirm' });
  }

  async confirmDisconnect(fullName: string): Promise<boolean> {
    return await this.prompt.confirm(`Disconnect ${fullName}? Nothing is deleted on GitHub.`, false, { skipFlag: '--confirm' });
  }

  presentDisconnected(): void {
    this.line(CliTheme.accent('Disconnected'));
  }

  presentDisconnectCancelled(): void {
    this.line(CliTheme.soft('Nothing changed.'));
  }

  presentFailure(failure: GitHubFailure): void {
    this.error(formatGitHubFailure(failure));
  }

  presentError(error: Error): void {
    this.error(error.message);
  }

  private error(sentence: string): void {
    this.closeOpenLine();
    this.writeError(`${CliTheme.error(`Error: ${sentence}`)}\n`);
    process.exitCode = 1;
  }

  private open(text: string): void {
    this.write(text);
    this.lineOpen = true;
  }

  private line(text: string): void {
    this.write(`${text}\n`);
    this.lineOpen = false;
  }

  private closeOpenLine(): void {
    if (this.lineOpen) {
      this.write('\n');
      this.lineOpen = false;
    }
  }
}
