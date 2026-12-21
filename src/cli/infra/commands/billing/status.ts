import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingStatus } from '@/cli/domain/interactors/command-billing-status';

import { runBillingCommand } from './run-billing-command';

export function createBillingStatusCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('status');

  command
    .description('Show the plan, the next renewal or scheduled change, the credits, and the card')
    .option('--json', "Print the SDK's answer as JSON, with the credits figures")
    .action(async (options: { json?: boolean }) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingStatus(context, presenter).execute(options);
      });
    });

  return command;
}
