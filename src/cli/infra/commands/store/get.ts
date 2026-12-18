import { Command } from 'commander';

import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandStoreGet } from '@/cli/domain/interactors/command-store-get';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import type { StoreBrowseDependencies } from './list';

export function createStoreGetCommand(deps: StoreBrowseDependencies): Command {
  const command = new Command('get');

  command
    .description('Read one document from a store by its partition key')
    .argument('<store>', 'Store name')
    .requiredOption('--key <key>', 'Partition key value of the document')
    .option('--sort-key <sortKey>', 'Sort key value of the document; required when the store has a sort key')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(async (storeName: string, options: { key: string; sortKey?: string; siteId?: string; target?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandStoreGet(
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
          siteId: options.siteId,
          target: options.target,
        });
      });
    });

  return command;
}
