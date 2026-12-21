import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingPlans } from '@/cli/domain/interactors/command-billing-plans';

import { runBillingCommand } from './run-billing-command';

export function createBillingPlansCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('plans');

  command
    .description('List the plans; * marks the plan in force')
    .option('--json', "Print the SDK's catalog as JSON")
    .action(async (options: { json?: boolean }) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingPlans(context, presenter).execute(options);
      });
    });

  return command;
}
