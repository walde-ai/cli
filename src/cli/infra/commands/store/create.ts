import { Command } from 'commander';

import { Runtime } from '@/cli/infra/runtime';
import { CommandStoreCreate } from '@/cli/domain/interactors/command-store-create';

export type StoreCreateDependencies = Record<string, never>;

export function createStoreCreateCommand(_deps: StoreCreateDependencies): Command {
  const command = new Command('create');

  command
    .description('Scaffold a new store with the default settings')
    .requiredOption('--name <Name>', "Store's PascalCase name, with or without the Store suffix (e.g. Leads or LeadsStore)")
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandStoreCreate();
        await interactor.execute({
          name: options.name,
          targetPath: options.targetPath,
        });
      });
    });

  return command;
}
