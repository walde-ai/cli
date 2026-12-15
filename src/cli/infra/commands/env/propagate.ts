import { Command } from 'commander';
import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandEnvPropagate } from '@/cli/domain/interactors/command-env-propagate';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import type { EnvCommandDependencies } from './list';

export function createEnvPropagateCommand(deps: EnvCommandDependencies): Command {
  const command = new Command('propagate');

  command
    .description('Trigger propagation of saved environment values to the Cloud APIs of a site')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--wait <seconds>', 'Wait up to <seconds> for propagation to complete', (raw) => Number.parseFloat(raw))
    .action(async (options: {
      siteId?: string;
      target?: string;
      wait?: number;
    }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandEnvPropagate(
          deps.credentialsProvider,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
          deps.presenter,
        );
        await interactor.execute({
          siteId: options.siteId,
          target: options.target,
          wait: options.wait,
        });
      });
    });

  return command;
}
