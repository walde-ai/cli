import { Command } from 'commander';

import { type CredentialsProvider, FileWorkspaceConfigRepo, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { CommandLinkedAccount } from '@/cli/domain/interactors/linked-account/command-linked-account';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { withCommonOptions } from '@/cli/infra/commands/common-options';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { Runtime } from '@/cli/infra/runtime';

export interface LinkedAccountCommandGroupDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly configLoader: ILoadConfig;
}

const ACCOUNT_ARGUMENT = ['<account>', 'The phone number with its country code, or the id that list prints'] as const;
const CHANNEL_OPTION = ['--channel <channel>', 'whatsapp or telegram, when both have an account with this number'] as const;
const JSON_OPTION = ['--json', 'Print the answer of the API as JSON'] as const;

/**
 * Creates the `linked-account` command group: which agent answers on the
 * accounts that are linked to the people of the business.
 *
 *   - `linked-account list`         — the accounts and who gets their messages
 *   - `linked-account set-agent`    — give an account a default agent
 *   - `linked-account remove-agent` — give an account back to Walde
 */
export function createLinkedAccountCommandGroup(deps: LinkedAccountCommandGroupDependencies): Command {
  const list = new Command('list')
    .description('The accounts on WhatsApp and Telegram linked to your people, and who gets their messages')
    .option(...JSON_OPTION)
    .action(async ({ json }: { json?: boolean }) => {
      await runLinkedAccount(deps, async (command) => await command.list({ json: json === true }));
    });
  const setAgent = new Command('set-agent')
    .description('Send the messages of an account to one of your agents; Walde cannot be reached from it any more')
    .argument(...ACCOUNT_ARGUMENT)
    .requiredOption('--profile <profile>', 'The profile of the agent, which needs a chat')
    .requiredOption('--policy <policy>', 'open: your other agents can be reached by name; exclusive: only this agent')
    .option('--project <projectId>', 'Project identifier (default: the walde.json workspace)')
    .option(...CHANNEL_OPTION)
    .option(...JSON_OPTION)
    .action(async (account: string, { json, ...options }: { profile: string; policy: string; project?: string; channel?: string; json?: boolean }) => {
      await runLinkedAccount(deps, async (command) => await command.setAgent({ ...options, account, json: json === true }));
    });
  const removeAgent = new Command('remove-agent')
    .description('Give the messages of an account back to Walde')
    .argument(...ACCOUNT_ARGUMENT)
    .option(...CHANNEL_OPTION)
    .option(...JSON_OPTION)
    .action(async (account: string, { json, ...options }: { channel?: string; json?: boolean }) => {
      await runLinkedAccount(deps, async (command) => await command.removeAgent({ ...options, account, json: json === true }));
    });

  return new Command('linked-account')
    .description('Choose which agent answers on the WhatsApp and Telegram accounts of your people')
    .addCommand(withCommonOptions(list))
    .addCommand(withCommonOptions(setAgent))
    .addCommand(withCommonOptions(removeAgent));
}

/** A user error or an SDK error prints `Error: <sentence>` and exits 1; anything else goes to the runtime. */
async function runLinkedAccount(deps: LinkedAccountCommandGroupDependencies, run: (command: CommandLinkedAccount) => Promise<void>): Promise<void> {
  const presenter = PresenterFactory.createLinkedAccountPresenter();
  await new Runtime().run(async () => {
    try {
      await run(new CommandLinkedAccount({ ...deps, workspaceLookup: new FileWorkspaceConfigRepo() }, presenter));
    } catch (error) {
      if (!(error instanceof UserError || error instanceof WaldeError)) {
        throw error;
      }
      presenter.presentError(error);
    }
  });
}
