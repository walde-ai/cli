import { Command } from 'commander';

import { CommandUserPoolCreate } from '@/cli/domain/interactors/command-user-pool-create';
import { Runtime } from '@/cli/infra/runtime';

export type UserPoolCreateDependencies = Record<string, never>;

export function createUserPoolCreateCommand(_deps: UserPoolCreateDependencies): Command {
  const command = new Command('create');

  command
    .description('Scaffold a new user pool with the default settings')
    .requiredOption(
      '--name <Name>',
      "User pool's PascalCase name, with or without the UserPool suffix (e.g. Users or UsersUserPool)",
    )
    .option('--default', 'Mark the new user pool as the default pool', false)
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options: { name: string; default?: boolean; targetPath?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandUserPoolCreate();
        await interactor.execute({
          name: options.name,
          default: options.default === true,
          targetPath: options.targetPath,
        });
      });
    });

  return command;
}
