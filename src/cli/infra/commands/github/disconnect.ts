import { Command } from 'commander';

import { CommandGitHubDisconnect } from '@/cli/domain/interactors/github/command-github-disconnect';

import type { GitHubCommandGroupDependencies } from './index';
import { runGitHubCommand } from './run-github-command';

export function createGitHubDisconnectCommand(deps: GitHubCommandGroupDependencies): Command {
  const command = new Command('disconnect');

  command
    .description('Stop syncing the project with GitHub; nothing is deleted on GitHub')
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .option('--confirm', 'Skip the confirmation')
    .action(async (options: { project?: string; confirm?: boolean }) => {
      await runGitHubCommand(deps, async (commandDeps, presenter) => {
        await new CommandGitHubDisconnect(commandDeps, presenter).execute(options);
      });
    });

  return command;
}
