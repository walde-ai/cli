import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GitHubConnection } from '@walde.ai/sdk';

import {
  GITHUB_PLAIN,
  GitHubPresenterV1,
  formatGitHubFailure,
  formatGitHubLastSync,
  formatGitHubStatus,
  formatGitHubStatusJson,
  formatGitHubSyncStep,
  formatGitHubSyncWait,
} from '@/cli/infra/presenters/github-presenter-v1';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';

/**
 * The surfaces of `walde github` (spec issues/2026-12-18-github-integration,
 * spec-02, Surfaces > CLI), line by line. The formatters are pinned without
 * colour; the presenter is pinned with colour stripped from what it writes.
 */

const INSTALL_URL = 'https://github.com/apps/walde/installations/new?state=eyJ0bnQiOi';
const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize?client_id=Iv23li&state=eyJ0bnQiOi';
const REPO = 'alessandro-maggio/bonanno-rappresentanze';
const REPO_URL = `https://github.com/${REPO}`;

const SYNCED: GitHubConnection = {
  state: 'synced',
  repository: { fullName: REPO, url: REPO_URL, private: true },
  branch: 'walde',
  lastSync: { changeId: '9f3c2a1e5b7d', title: 'Add pricing page hero', direction: 'to-github', at: '2026-12-18T10:42:07.000Z' },
  conflict: null,
  installationId: '58120394',
};

const CONFLICT: GitHubConnection = { ...SYNCED, state: 'conflict', conflict: { pullRequestUrl: `${REPO_URL}/pull/3` } };
const NO_ACCESS: GitHubConnection = { ...SYNCED, state: 'no-access' };
const FAILED: GitHubConnection = { ...SYNCED, state: 'failed' };

const ANSI = /\u001b\[[0-9;]*m/g;

function fakePrompt(): IPromptComponent & Record<'text' | 'password' | 'select' | 'confirm', ReturnType<typeof vi.fn>> {
  return {
    text: vi.fn(async () => 'walde'),
    password: vi.fn(),
    select: vi.fn(async () => 'new'),
    confirm: vi.fn(async () => true),
  };
}

function presenter(terminal = true): { presenter: GitHubPresenterV1; prompt: ReturnType<typeof fakePrompt>; out: () => string; err: () => string } {
  const prompt = fakePrompt();
  let stdout = '';
  let stderr = '';
  const subject = new GitHubPresenterV1(prompt, () => terminal, (text) => { stdout += text; }, (text) => { stderr += text; });
  return { presenter: subject, prompt, out: () => stdout.replace(ANSI, ''), err: () => stderr.replace(ANSI, '') };
}

beforeEach(() => {
  process.exitCode = 0;
});

afterEach(() => {
  process.exitCode = 0;
});

describe('walde github connect', () => {
  it('prints the browser step, the wait, and the steps of a connect, each step closing its own line', () => {
    const { presenter: p, out } = presenter();
    p.presentProject('Bonanno Rappresentanze');
    p.presentInstallUrl(INSTALL_URL);
    p.presentWaiting();
    p.presentInstalled('alessandro-maggio');
    p.presentCreating(REPO);
    p.presentStepDone();
    p.presentSyncStep({ kind: 'connect', branch: 'walde' });
    p.presentSyncWait({ kind: 'settled', connection: SYNCED }, null);
    p.presentConnected(REPO_URL);
    expect(out()).toBe([
      'Project: Bonanno Rappresentanze',
      'Install the Walde GitHub App in your browser:',
      `  ${INSTALL_URL}`,
      'Waiting for GitHub… installed on alessandro-maggio',
      `Creating ${REPO}… done`,
      'Syncing main → walde… done',
      `Connected  ${REPO_URL}`,
      '',
    ].join('\n'));
    expect(process.exitCode).toBe(0);
  });

  it('pads the prompt labels so the answers line up after "? "', async () => {
    const { presenter: p, prompt } = presenter();
    await p.askAccount(['alessandro-maggio']);
    await p.askRepositoryKind();
    await p.askName('bonanno-rappresentanze');
    prompt.select.mockResolvedValueOnce('private');
    await p.askVisibility();
    await p.askBranch('walde');
    const labels = [...prompt.select.mock.calls, ...prompt.text.mock.calls].map((call) => `? ${call[0] as string}`);
    expect(labels).toEqual(['? Account     ', '? Repository  ', '? Visibility  ', '? Name        ', '? Branch      ']);
    expect(prompt.select.mock.calls[1]?.[1]).toEqual([{ name: 'New', value: 'new' }, { name: 'Existing', value: 'existing' }]);
    expect(prompt.select.mock.calls[2]?.[1]).toEqual([{ name: 'Private', value: 'private' }, { name: 'Public', value: 'public' }]);
    expect(prompt.text.mock.calls[0]?.[1]).toMatchObject({ default: 'bonanno-rappresentanze' });
    expect(prompt.text.mock.calls[1]?.[1]).toMatchObject({ default: 'walde' });
  });

  it('prints the authorize step of a personal repository', () => {
    const { presenter: p, out } = presenter();
    p.presentAuthorizeUrl(AUTHORIZE_URL);
    p.presentWaiting();
    p.presentAuthorized('alessandro-maggio');
    p.presentCreating(REPO);
    p.presentStepDone();
    expect(out()).toBe([
      'Authorize Walde on GitHub in your browser:',
      `  ${AUTHORIZE_URL}`,
      'Waiting for GitHub… authorized as alessandro-maggio',
      `Creating ${REPO}… done`,
      '',
    ].join('\n'));
  });

  it('ends a wait that timed out on its own line and exits 1', () => {
    const { presenter: p, out } = presenter();
    p.presentWaiting();
    p.presentWaitTimedOut();
    expect(out()).toBe('Waiting for GitHub… timed out after 10 minutes. Run walde github connect again.\n');
    expect(process.exitCode).toBe(1);
  });

  it('prints a sync still running after five minutes and exits 0', () => {
    const { presenter: p, out } = presenter();
    p.presentSyncStep({ kind: 'connect', branch: 'walde' });
    p.presentSyncWait({ kind: 'still-running' }, null);
    expect(out()).toBe('Syncing main → walde… still running. Check with walde github status.\n');
    expect(process.exitCode).toBe(0);
  });

  it('words every refusal of the spec', () => {
    expect(formatGitHubFailure({ kind: 'branch-exists', branch: 'website', fullName: 'bonanno/site' }))
      .toBe('the branch website already exists in bonanno/site. Choose a new branch.');
    expect(formatGitHubFailure({ kind: 'repository-exists', fullName: REPO }))
      .toBe(`${REPO} already exists. Choose another name or use --repo.`);
    expect(formatGitHubFailure({ kind: 'no-access', fullName: 'bonanno/private-thing', settingsUrl: 'https://github.com/settings/installations/58120394' }))
      .toBe('the Walde GitHub App cannot reach bonanno/private-thing. Give it access: https://github.com/settings/installations/58120394');
    expect(formatGitHubFailure({ kind: 'already-connected', projectName: 'Bonanno Rappresentanze', fullName: REPO }))
      .toBe(`Bonanno Rappresentanze is already connected to ${REPO}. Run walde github disconnect first.`);
    expect(formatGitHubFailure({ kind: 'no-terminal-prompts' }))
      .toBe('no terminal to answer the prompts. Pass --create <name> or --repo <owner/name>.');
    expect(formatGitHubFailure({ kind: 'no-terminal-install' }))
      .toBe('no terminal to wait for the install. Install the app, then run walde github connect again.');
    expect(formatGitHubFailure({ kind: 'name-mismatch' })).toBe('the branch name does not match.');
    expect(formatGitHubFailure({ kind: 'refused', message: 'The branch is not a valid git branch name.' }))
      .toBe('The branch is not a valid git branch name.');
  });

  it('prints a failure as "Error: ..." on stderr, closing the open step first, and exits 1', () => {
    const { presenter: p, out, err } = presenter();
    p.presentInstallUrl(INSTALL_URL);
    p.presentFailure({ kind: 'no-terminal-install' });
    expect(out()).toBe(`Install the Walde GitHub App in your browser:\n  ${INSTALL_URL}\n`);
    expect(err()).toBe('Error: no terminal to wait for the install. Install the app, then run walde github connect again.\n');
    expect(process.exitCode).toBe(1);

    const second = presenter();
    second.presenter.presentConnecting('bonanno/site');
    second.presenter.presentFailure({ kind: 'branch-exists', branch: 'website', fullName: 'bonanno/site' });
    expect(second.out()).toBe('Connecting bonanno/site… \n');
    expect(second.err()).toBe('Error: the branch website already exists in bonanno/site. Choose a new branch.\n');
  });
});

describe('walde github status', () => {
  it('prints a synced connection with its last sync in UTC', () => {
    expect(formatGitHubStatus(SYNCED, null, GITHUB_PLAIN)).toBe([
      `Repository  ${REPO}`,
      'Branch      walde',
      'State       synced',
      'Last sync   9f3c2a1 Add pricing page hero · 18 Dec 2026, 10:42 UTC',
    ].join('\n'));
  });

  it('prints a conflict with the pull request that resolves it', () => {
    expect(formatGitHubStatus(CONFLICT, null, GITHUB_PLAIN)).toBe([
      `Repository  ${REPO}`,
      'Branch      walde',
      'State       needs attention: changes on GitHub conflict with Walde',
      `Resolve     ${REPO_URL}/pull/3`,
    ].join('\n'));
  });

  it('prints a repository Walde can no longer reach with the install URL that reconnects it', () => {
    expect(formatGitHubStatus(NO_ACCESS, INSTALL_URL, GITHUB_PLAIN).split('\n').slice(2)).toEqual([
      'State       needs attention: Walde can no longer reach this repository',
      `Reconnect   ${INSTALL_URL}`,
    ]);
  });

  it('prints a connection whose syncs failed with the command that retries', () => {
    expect(formatGitHubStatus(FAILED, null, GITHUB_PLAIN).split('\n').slice(2)).toEqual([
      "State       needs attention: Walde couldn't sync with GitHub",
      'Retry       walde github sync',
    ]);
  });

  it('prints a sync in progress, and Not connected', () => {
    expect(formatGitHubStatus({ ...SYNCED, state: 'syncing', lastSync: null }, null, GITHUB_PLAIN).split('\n').slice(2))
      .toEqual(['State       syncing']);
    expect(formatGitHubStatus(null, null, GITHUB_PLAIN)).toBe('Not connected');
  });

  it('prints --json on one line in the order of the spec, without the installation, and null when not connected', () => {
    expect(formatGitHubStatusJson({ ...SYNCED, lastSync: { ...SYNCED.lastSync!, changeId: '9f3c2a1e', at: '2026-12-18T10:42:07.000Z' } })).toBe(
      '{"state":"synced","repository":{"fullName":"alessandro-maggio/bonanno-rappresentanze","url":"https://github.com/alessandro-maggio/bonanno-rappresentanze","private":true},"branch":"walde","lastSync":{"changeId":"9f3c2a1e","title":"Add pricing page hero","direction":"to-github","at":"2026-12-18T10:42:07.000Z"},"conflict":null}',
    );
    expect(formatGitHubStatusJson(null)).toBe('null');
  });

  it('formats the last sync of a single-digit day without padding', () => {
    expect(formatGitHubLastSync({ changeId: 'abcdef0123', title: 'Fix', direction: 'both', at: '2026-01-05T07:03:00.000Z' }))
      .toBe('abcdef0 Fix · 5 Jan 2026, 07:03 UTC');
  });
});

describe('walde github sync, replace and disconnect', () => {
  it('opens each sync line as the spec writes it', () => {
    expect(formatGitHubSyncStep({ kind: 'connect', branch: 'walde' })).toBe('Syncing main → walde… ');
    expect(formatGitHubSyncStep({ kind: 'sync', branch: 'walde' })).toBe('Syncing main ⇄ walde… ');
    expect(formatGitHubSyncStep({ kind: 'replace' })).toBe('Replacing… ');
  });

  it('ends a sync that did not reach synced with the state and what to do, as a failure', () => {
    expect(formatGitHubSyncWait({ kind: 'settled', connection: CONFLICT }, null, GITHUB_PLAIN)).toEqual({
      text: `needs attention: changes on GitHub conflict with Walde\nResolve     ${REPO_URL}/pull/3`,
      failed: true,
    });
    expect(formatGitHubSyncWait({ kind: 'settled', connection: SYNCED }, null, GITHUB_PLAIN)).toEqual({ text: 'done', failed: false });
  });

  it('prints sync, replace and disconnect as the spec does', async () => {
    const { presenter: p, prompt, out } = presenter();
    p.presentSyncStep({ kind: 'sync', branch: 'walde' });
    p.presentSyncWait({ kind: 'settled', connection: SYNCED }, null);
    p.presentReplaceWarning('walde');
    await p.askBranchConfirmation();
    p.presentSyncStep({ kind: 'replace' });
    p.presentSyncWait({ kind: 'settled', connection: SYNCED }, null);
    await p.confirmDisconnect(REPO);
    p.presentDisconnected();
    expect(out()).toBe([
      'Syncing main ⇄ walde… done',
      "Replace walde on GitHub with Walde's main? Changes only on GitHub are lost.",
      'Replacing… done',
      'Disconnected',
      '',
    ].join('\n'));
    expect(prompt.text).toHaveBeenCalledWith('Type the branch name to confirm:', { skipFlag: '--confirm' });
    expect(prompt.confirm).toHaveBeenCalledWith(`Disconnect ${REPO}? Nothing is deleted on GitHub.`, false, { skipFlag: '--confirm' });
  });

  it('answers whether a terminal is attached from the injected check', () => {
    expect(presenter(true).presenter.hasTerminal()).toBe(true);
    expect(presenter(false).presenter.hasTerminal()).toBe(false);
  });
});
