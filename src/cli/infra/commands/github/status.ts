import { Command } from 'commander';

import { CommandGitHubStatus } from '@/cli/domain/interactors/github/command-github-status';

import type { GitHubCommandGroupDependencies } from './index';
import { runGitHubCommand } from './run-github-command';

export function createGitHubStatusCommand(deps: GitHubCommandGroupDependencies): Command {
  const command = new Command('status');

  command
    .description("The project's GitHub connection and what to do when it needs attention")
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .option('--json', 'Print the connection as JSON, null when not connected')
    .action(async (options: { project?: string; json?: boolean }) => {
      await runGitHubCommand(deps, async (commandDeps, presenter) => {
        await new CommandGitHubStatus(commandDeps, presenter).execute(options);
      });
    });

  return command;
}
