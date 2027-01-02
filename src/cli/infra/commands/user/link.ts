import { LOCAL_DEV_SERVER_PORT } from '@walde.ai/sdk';
import { Command } from 'commander';

import { CommandUserLink } from '@/cli/domain/interactors/command-user-link';

import { parsePort } from '../parse-port';
import { buildUserPoolTargetResolver, runUserAccounts, type UserAccountsFlags, type UserCommandDependencies, withUserAccountsOptions } from './shared';

export function createUserLinkCommand(deps: UserCommandDependencies): Command {
  return withUserAccountsOptions(new Command('link'))
    .description('Create a link with which a user connects their own WhatsApp or Telegram account')
    .requiredOption('--channel <channel>', 'whatsapp or telegram')
    .option('--port <port>', `The port walde dev serves on, for --local (${LOCAL_DEV_SERVER_PORT})`, parsePort, LOCAL_DEV_SERVER_PORT)
    .action(async ({ channel, email, id, json, local, pool, port, siteId, target, targetPath }: UserAccountsFlags & { readonly channel: string; readonly port: number }) => {
      await runUserAccounts(async (presenter) => {
        await new CommandUserLink(buildUserPoolTargetResolver(deps), presenter)
          .execute({ channel, email, id, json, local: local === true, pool, port, siteId, target, targetPath });
      });
    });
}
