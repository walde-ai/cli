import { Command } from 'commander';

import { CommandDeployRestore } from '@/cli/domain/interactors/command-deploy-restore';

import type { DeployCommandDependencies } from './index';
import { runDeployCommand } from './run-deploy-command';

export function createDeployRestoreCommand(deps: DeployCommandDependencies): Command {
  const command = new Command('restore');

  command
    .description('Deploy a recorded change to a stage; the stage branch does not move')
    .argument('<commit>', 'The change: 4 to 40 hexadecimal characters of its commit id')
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .option('--target <stage>', 'The stage to deploy to (required)')
    .option('--yes', 'Skip the stage name confirmation')
    .action(async (commit: string, options: { project?: string; target?: string; yes?: boolean }) => {
      await runDeployCommand(deps, async (projectDeps, presenter) => {
        await new CommandDeployRestore(projectDeps, presenter).execute({ changeId: commit, ...options });
      });
    });

  return command;
}
