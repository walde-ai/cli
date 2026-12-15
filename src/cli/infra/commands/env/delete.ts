import { Command } from 'commander';
import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandEnvDelete } from '@/cli/domain/interactors/command-env-delete';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import type { EnvCommandDependencies } from './list';

export function createEnvDeleteCommand(deps: EnvCommandDependencies): Command {
  const command = new Command('delete');

  command
    .description('Delete the value of a declared environment variable or secret (keeps the declaration)')
    .argument('<name>', 'Declared environment entry name')
    .option('--confirm', 'Skip confirmation prompt')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--wait <seconds>', 'Wait up to <seconds> for propagation to complete', (raw) => Number.parseFloat(raw))
    .action(async (name: string, options: {
      confirm?: boolean;
      siteId?: string;
      target?: string;
      wait?: number;
    }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandEnvDelete(
          deps.credentialsProvider,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
          deps.presenter,
        );
        await interactor.execute({
          name,
          confirm: options.confirm,
          siteId: options.siteId,
          target: options.target,
          wait: options.wait,
        });
      });
    });

  return command;
}
