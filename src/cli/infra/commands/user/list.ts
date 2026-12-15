import { Command } from 'commander';
import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { CommandUserList } from '@/cli/domain/interactors/command-user-list';
import { Runtime } from '@/cli/infra/runtime';
import {
  buildUserPoolTargetResolver,
  withUserTargetOptions,
  type UserCommandDependencies,
  type UserTargetFlags,
} from './shared';

export function createUserListCommand(deps: UserCommandDependencies): Command {
  const command = withUserTargetOptions(new Command('list'));

  command
    .description('List users in a user pool')
    .action(async (options: UserTargetFlags) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandUserList(
          buildUserPoolTargetResolver(deps),
          deps.presenter,
          MakeWaldeWorkspace,
        );
        await interactor.execute({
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
