import { Command } from 'commander';

import { CommandDeployStatus } from '@/cli/domain/interactors/command-deploy-status';

import type { DeployCommandDependencies } from './index';
import { runDeployCommand } from './run-deploy-command';

export function createDeployStatusCommand(deps: DeployCommandDependencies): Command {
  const command = new Command('status');

  command
    .description('Show what a stage shows now, a change\'s latest deployment there, or one deployment')
    .argument('[ref]', 'A commit (4 to 40 hexadecimal characters) or a deployment id')
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .option('--target <stage>', 'The stage to read (default: every stage)')
    .action(async (ref: string | undefined, options: { project?: string; target?: string }) => {
      await runDeployCommand(deps, async (projectDeps, presenter) => {
        await new CommandDeployStatus(projectDeps, presenter).execute({ ref, ...options });
      });
    });

  return command;
}
