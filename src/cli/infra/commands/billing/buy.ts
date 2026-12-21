import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingBuy } from '@/cli/domain/interactors/command-billing-buy';

import { runBillingCommand } from './run-billing-command';

export function createBillingBuyCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('buy');

  command
    .description('Buy whole credits with the saved card')
    .argument('<quantity>', 'How many credits, from 1 to 200')
    .option('--yes', 'Answer every prompt yes')
    .option('--accept-terms', 'Accept the terms and conditions (consumers)')
    .action(async (quantity: string, options: { yes?: boolean; acceptTerms?: boolean }) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingBuy(context, presenter).execute({ quantity, ...options });
      });
    });

  return command;
}
