import { Command } from 'commander';

import { CommandUserUnlink } from '@/cli/domain/interactors/command-user-unlink';

import { buildUserPoolTargetResolver, runUserAccounts, type UserAccountsFlags, type UserCommandDependencies, withUserAccountsOptions } from './shared';

export function createUserUnlinkCommand(deps: UserCommandDependencies): Command {
  return withUserAccountsOptions(new Command('unlink'))
    .description('Disconnect a WhatsApp or Telegram account from a user')
    .requiredOption('--account <id>', 'The id that walde user accounts prints')
    .action(async ({ account, email, id, json, local, pool, siteId, target, targetPath }: UserAccountsFlags & { readonly account: string }) => {
      await runUserAccounts(async (presenter) => {
        await new CommandUserUnlink(buildUserPoolTargetResolver(deps), presenter)
          .execute({ account, email, id, json, local: local === true, pool, siteId, target, targetPath });
      });
    });
}
