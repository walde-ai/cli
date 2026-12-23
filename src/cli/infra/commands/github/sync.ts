import { Command } from 'commander';

import { CommandGitHubSync } from '@/cli/domain/interactors/github/command-github-sync';

import type { GitHubCommandGroupDependencies } from './index';
import { runGitHubCommand } from './run-github-command';

export function createGitHubSyncCommand(deps: GitHubCommandGroupDependencies): Command {
  const command = new Command('sync');

  command
    .description("Sync the project's main and the GitHub branch now")
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .action(async (options: { project?: string }) => {
      await runGitHubCommand(deps, async (commandDeps, presenter) => {
        await new CommandGitHubSync(commandDeps, presenter).execute(options);
      });
    });

  return command;
}
