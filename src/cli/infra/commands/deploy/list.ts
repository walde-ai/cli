import { Command } from 'commander';

import { CommandDeployList } from '@/cli/domain/interactors/command-deploy-list';

import type { DeployCommandDependencies } from './index';
import { runDeployCommand } from './run-deploy-command';

export function createDeployListCommand(deps: DeployCommandDependencies): Command {
  const command = new Command('list');

  command
    .description('List the changes of a project and when each went live on each stage, newest first')
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .option('--target <stage>', "List this stage's deployments instead")
    .option('--limit <n>', 'How many rows to list, from 1 to 50 (default: 20)')
    .option('--before <id>', 'List what is older than this commit (or deployment id with --target)')
    .option('--json', 'Print the API payload as JSON')
    .action(async (options: { project?: string; target?: string; limit?: string; before?: string; json?: boolean }) => {
      await runDeployCommand(deps, async (projectDeps, presenter) => {
        await new CommandDeployList(projectDeps, presenter).execute(options);
      });
    });

  return command;
}
