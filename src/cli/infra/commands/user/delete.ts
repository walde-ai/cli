import { Command } from 'commander';
import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { CommandUserDelete } from '@/cli/domain/interactors/command-user-delete';
import { Runtime } from '@/cli/infra/runtime';
import {
  buildUserPoolTargetResolver,
  withUserTargetOptions,
  type UserCommandDependencies,
  type UserTargetFlags,
} from './shared';

interface UserDeleteFlags extends UserTargetFlags {
  readonly email?: string;
  readonly id?: string;
  readonly confirm?: boolean;
}

export function createUserDeleteCommand(deps: UserCommandDependencies): Command {
  const command = withUserTargetOptions(new Command('delete'));

  command
    .description('Delete a user from a user pool')
    .option('--email <email>', 'Email address of the user')
    .option('--id <id>', 'User id (sub) of the user')
    .option('--confirm', 'Skip confirmation prompt', false)
    .action(async (options: UserDeleteFlags) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandUserDelete(
          buildUserPoolTargetResolver(deps),
          deps.presenter,
          MakeWaldeWorkspace,
        );
        await interactor.execute({
          email: options.email,
          id: options.id,
          confirm: options.confirm === true,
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
