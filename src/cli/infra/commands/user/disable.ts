import { Command } from 'commander';
import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { CommandUserDisable } from '@/cli/domain/interactors/command-user-disable';
import { Runtime } from '@/cli/infra/runtime';
import {
  buildUserPoolTargetResolver,
  withUserTargetOptions,
  type UserCommandDependencies,
  type UserTargetFlags,
} from './shared';

interface UserSelectorFlags extends UserTargetFlags {
  readonly email?: string;
  readonly id?: string;
}

export function createUserDisableCommand(deps: UserCommandDependencies): Command {
  const command = withUserTargetOptions(new Command('disable'));

  command
    .description('Disable a user in a user pool')
    .option('--email <email>', 'Email address of the user')
    .option('--id <id>', 'User id (sub) of the user')
    .action(async (options: UserSelectorFlags) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandUserDisable(
          buildUserPoolTargetResolver(deps),
          deps.presenter,
          MakeWaldeWorkspace,
        );
        await interactor.execute({
          email: options.email,
          id: options.id,
          pool: options.pool,
          siteId: options.siteId,
          target: options.target,
          local: options.local === true,
          targetPath: options.targetPath,
        });
      });
    });

  return command;
}
