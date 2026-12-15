import { Command } from 'commander';

import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandStorePut } from '@/cli/domain/interactors/command-store-put';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import type { StoreBrowseDependencies } from './list';

export function createStorePutCommand(deps: StoreBrowseDependencies): Command {
  const command = new Command('put');

  command
    .description('Create or replace a document in a store from a JSON file')
    .argument('<store>', 'Store name')
    .requiredOption('--file <path>', 'Path to a JSON file containing the document')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(async (storeName: string, options: { file: string; siteId?: string; target?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandStorePut(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
        );
        await interactor.execute({
          storeName,
          filePath: options.file,
          siteId: options.siteId,
          target: options.target,
        });
      });
    });

  return command;
}
