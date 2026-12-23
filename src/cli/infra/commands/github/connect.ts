import { Command } from 'commander';

import { CommandGitHubConnect } from '@/cli/domain/interactors/github/command-github-connect';

import type { GitHubCommandGroupDependencies } from './index';
import { runGitHubCommand } from './run-github-command';

export function createGitHubConnectCommand(deps: GitHubCommandGroupDependencies): Command {
  const command = new Command('connect');

  command
    .description("Connect the project to a branch of a GitHub repository; Walde keeps it in sync with the project's main")
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .option('--create <name>', 'Create a repository of this name; with --repo, nothing is asked')
    .option('--repo <owner/name>', 'Connect an existing repository')
    .option('--branch <name>', 'The branch Walde keeps in sync (default: walde)')
    .option('--public', 'Create the repository public (default: private)')
    .option('--account <login>', 'The GitHub account the app is installed on, when there are several')
    .action(async (options: { project?: string; create?: string; repo?: string; branch?: string; public?: boolean; account?: string }) => {
      await runGitHubCommand(deps, async (commandDeps, presenter) => {
        await new CommandGitHubConnect(commandDeps, presenter).execute(options);
      });
    });

  return command;
}
