import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingInvoice } from '@/cli/domain/interactors/command-billing-invoice';

import { runBillingCommand } from './run-billing-command';

export function createBillingInvoiceCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('invoice');

  command
    .description("Print an invoice's PDF address")
    .argument('<number>', 'The invoice number (WLD-2026-0187) or its id (in_...)')
    .action(async (ref: string) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingInvoice(context, presenter).execute({ ref });
      });
    });

  return command;
}
