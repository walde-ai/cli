import { Command } from 'commander';
import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { CommandUserAddGroup } from '@/cli/domain/interactors/command-user-add-group';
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

export function createUserAddGroupCommand(deps: UserCommandDependencies): Command {
  const command = withUserTargetOptions(new Command('add-group'));

  command
    .description('Add a user to a group in a user pool')
    .option('--email <email>', 'Email address of the user')
    .option('--id <id>', 'User id (sub) of the user')
    .requiredOption('--group <name>', 'Group name to add the user to')
    .action(async (options: UserGroupFlags) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandUserAddGroup(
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
