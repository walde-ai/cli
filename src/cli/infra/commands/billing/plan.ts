import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingPlan } from '@/cli/domain/interactors/command-billing-plan';

import { runBillingCommand } from './run-billing-command';

export function createBillingPlanCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('plan');

  command
    .description('Subscribe to a plan, upgrade now with the saved card, or downgrade at the renewal')
    .argument('<productId>', 'The plan, as walde billing plans names it (lite, pro)')
    .option('--yes', 'Answer every prompt yes')
    .option('--accept-terms', 'Accept the terms and conditions (consumers)')
    .action(async (productId: string, options: { yes?: boolean; acceptTerms?: boolean }) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingPlan(context, presenter).execute({ productId, ...options });
      });
    });

  return command;
}
