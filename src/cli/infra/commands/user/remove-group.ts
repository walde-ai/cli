import { Command } from 'commander';
import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { CommandUserRemoveGroup } from '@/cli/domain/interactors/command-user-remove-group';
import { Runtime } from '@/cli/infra/runtime';
import {
  buildUserPoolTargetResolver,
  withUserTargetOptions,
  type UserCommandDependencies,
  type UserTargetFlags,
} from './shared';

interface UserGroupFlags extends UserTargetFlags {
  readonly email?: string;
  readonly id?: string;
  readonly group: string;
}

export function createUserRemoveGroupCommand(deps: UserCommandDependencies): Command {
  const command = withUserTargetOptions(new Command('remove-group'));

  command
    .description('Remove a user from a group in a user pool')
    .option('--email <email>', 'Email address of the user')
    .option('--id <id>', 'User id (sub) of the user')
    .requiredOption('--group <name>', 'Group name to remove the user from')
    .action(async (options: UserGroupFlags) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandUserRemoveGroup(
          buildUserPoolTargetResolver(deps),
          deps.presenter,
          MakeWaldeWorkspace,
        );
        await interactor.execute({
          email: options.email,
          id: options.id,
          group: options.group,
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
