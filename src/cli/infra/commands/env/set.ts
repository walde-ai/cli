import { Command } from 'commander';
import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandEnvSet } from '@/cli/domain/interactors/command-env-set';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import type { EnvCommandDependencies } from './list';

export function createEnvSetCommand(deps: EnvCommandDependencies): Command {
  const command = new Command('set');

  command
    .description('Set or replace the value of a declared environment variable or secret')
    .argument('<name>', 'Declared environment entry name')
    .argument('[value]', 'Value (variables only; secrets use prompt or --from-stdin)')
    .option('--from-stdin', 'Read the value from standard input')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--wait <seconds>', 'Wait up to <seconds> for propagation to complete', (raw) => Number.parseFloat(raw))
    .action(async (name: string, value: string | undefined, options: {
      fromStdin?: boolean;
      siteId?: string;
      target?: string;
      wait?: number;
    }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandEnvSet(
          deps.credentialsProvider,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
          deps.presenter,
        );
        await interactor.execute({
          name,
          value,
          fromStdin: options.fromStdin,
          siteId: options.siteId,
          target: options.target,
          wait: options.wait,
        });
      });
    });

  return command;
}
