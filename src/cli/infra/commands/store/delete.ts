import { Command } from 'commander';

import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandStoreDelete } from '@/cli/domain/interactors/command-store-delete';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import type { StoreBrowseDependencies } from './list';

export function createStoreDeleteCommand(deps: StoreBrowseDependencies): Command {
  const command = new Command('delete');

  command
    .description('Permanently delete a document from a store')
    .argument('<store>', 'Store name')
    .requiredOption('--key <key>', 'Partition key value of the document')
    .option('--sort-key <sortKey>', 'Sort key value of the document; required when the store has a sort key')
    .option('--confirm', 'Skip the deletion confirmation prompt')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(
      async (
        storeName: string,
        options: { key: string; sortKey?: string; confirm?: boolean; siteId?: string; target?: string },
      ) => {
        const runtime = new Runtime();
        await runtime.run(async () => {
          const interactor = new CommandStoreDelete(
            deps.credentialsProvider,
            deps.presenter,
            new FileWorkspaceConfigRepo(),
            new ResolveTarget(deps.projectRepository),
            deps.configLoader,
          );
          await interactor.execute({
            storeName,
            key: options.key,
            sortKey: options.sortKey,
            confirm: options.confirm === true,
            siteId: options.siteId,
            target: options.target,
          });
        });
      },
    );

  return command;
}
