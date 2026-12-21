import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingCancel } from '@/cli/domain/interactors/command-billing-cancel';

import { runBillingCommand } from './run-billing-command';

export function createBillingCancelCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('cancel');

  command
    .description('Cancel the plan at the end of the period')
    .option('--yes', 'Skip the confirmation')
    .action(async (options: { yes?: boolean }) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingCancel(context, presenter).execute(options);
      });
    });

  return command;
}
