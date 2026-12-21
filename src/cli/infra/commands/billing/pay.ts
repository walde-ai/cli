import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingPay } from '@/cli/domain/interactors/command-billing-pay';

import { runBillingCommand } from './run-billing-command';

/** `walde billing pay` (spec issues/2026-12-19-stripe-billing, spec-04): pays what is overdue with the saved card. */
export function createBillingPayCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('pay');

  command
    .description('Pay what is overdue with the saved card; an overdue renewal restarts the plan today')
    .option('--yes', 'Answer the payment prompt yes')
    .action(async (options: { yes?: boolean }) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingPay(context, presenter).execute(options);
      });
    });

  return command;
}
