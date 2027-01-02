import { Command } from 'commander';

import { CommandUserAccounts } from '@/cli/domain/interactors/command-user-accounts';

import { buildUserPoolTargetResolver, runUserAccounts, type UserAccountsFlags, type UserCommandDependencies, withUserAccountsOptions } from './shared';

export function createUserAccountsCommand(deps: UserCommandDependencies): Command {
  return withUserAccountsOptions(new Command('accounts'))
    .description('List the WhatsApp and Telegram accounts that a user connected')
    .action(async ({ email, id, json, local, pool, siteId, target, targetPath }: UserAccountsFlags) => {
      await runUserAccounts(async (presenter) => {
        await new CommandUserAccounts(buildUserPoolTargetResolver(deps), presenter)
          .execute({ email, id, json, local: local === true, pool, siteId, target, targetPath });
      });
    });
}
