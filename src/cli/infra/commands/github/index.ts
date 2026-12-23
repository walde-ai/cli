import { Command } from 'commander';

import { CredentialsProvider } from '@walde.ai/sdk';

import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';

import { withCommonOptions } from '../common-options';
import { createGitHubConnectCommand } from './connect';
import { createGitHubDisconnectCommand } from './disconnect';
import { createGitHubReplaceCommand } from './replace';
import { createGitHubStatusCommand } from './status';
import { createGitHubSyncCommand } from './sync';

export type GitHubCommandGroupDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  /** The clock the waits for an install, an authorization, and a sync poll on. */
  clock: IWaitClock;
};

/**
 * Creates the `github` command group: a project's connection to a branch of
 * a GitHub repository (spec issues/2026-12-18-github-integration, spec-02).
 *
 *   - `github connect`     — connect the project to a new or an existing repository
 *   - `github status`      — the connection and what to do when it needs attention
 *   - `github sync`        — sync both sides now
 *   - `github replace`     — make the GitHub branch match Walde's main
 *   - `github disconnect`  — stop syncing; nothing is deleted on GitHub
 */
export function createGitHubCommandGroup(deps: GitHubCommandGroupDependencies): Command {
  const command = new Command('github');

  command.description("Keep a project's main in sync with a branch of a GitHub repository");
  command.addCommand(withCommonOptions(createGitHubConnectCommand(deps)));
  command.addCommand(withCommonOptions(createGitHubStatusCommand(deps)));
  command.addCommand(withCommonOptions(createGitHubSyncCommand(deps)));
  command.addCommand(withCommonOptions(createGitHubReplaceCommand(deps)));
  command.addCommand(withCommonOptions(createGitHubDisconnectCommand(deps)));

  return command;
}
