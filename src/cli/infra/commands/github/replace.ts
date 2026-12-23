import { Command } from 'commander';

import { CommandGitHubReplace } from '@/cli/domain/interactors/github/command-github-replace';

import type { GitHubCommandGroupDependencies } from './index';
import { runGitHubCommand } from './run-github-command';

export function createGitHubReplaceCommand(deps: GitHubCommandGroupDependencies): Command {
  const command = new Command('replace');

  command
    .description("Make the GitHub branch match the project's main; changes only on GitHub are lost")
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .option('--confirm', 'Skip the branch name confirmation')
    .action(async (options: { project?: string; confirm?: boolean }) => {
      await runGitHubCommand(deps, async (commandDeps, presenter) => {
        await new CommandGitHubReplace(commandDeps, presenter).execute(options);
      });
    });

  return command;
}
