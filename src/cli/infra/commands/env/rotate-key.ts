import { Command } from 'commander';
import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandEnvRotateKey } from '@/cli/domain/interactors/command-env-rotate-key';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import type { EnvCommandDependencies } from './list';

export function createEnvRotateKeyCommand(deps: EnvCommandDependencies): Command {
  const command = new Command('rotate-key');

  command
    .description('Rotate the encryption key of a site and re-encrypt all its secrets')
    .option('--confirm', 'Skip confirmation prompt')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--wait <seconds>', 'Wait up to <seconds> for propagation to complete', (raw) => Number.parseFloat(raw))
    .action(async (options: {
      confirm?: boolean;
      siteId?: string;
      target?: string;
      wait?: number;
    }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandEnvRotateKey(
          deps.credentialsProvider,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
          deps.presenter,
        );
        await interactor.execute({
          confirm: options.confirm,
          siteId: options.siteId,
          target: options.target,
          wait: options.wait,
        });
      });
    });

  return command;
}
