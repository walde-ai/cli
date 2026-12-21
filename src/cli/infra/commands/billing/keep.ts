import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingKeep } from '@/cli/domain/interactors/command-billing-keep';

import { runBillingCommand } from './run-billing-command';

export function createBillingKeepCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('keep');

  command
    .description('Keep the plan: undo a scheduled cancellation or downgrade')
    .action(async () => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingKeep(context, presenter).execute();
      });
    });

  return command;
}
