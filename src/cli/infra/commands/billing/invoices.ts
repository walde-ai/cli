import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingInvoices } from '@/cli/domain/interactors/command-billing-invoices';

import { runBillingCommand } from './run-billing-command';

export function createBillingInvoicesCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('invoices');

  command
    .description('List the paid invoices, newest first')
    .option('--limit <n>', 'How many invoices to list, from 1 to 50 (default: 24)')
    .option('--before <invoiceId>', 'List the invoices older than this one')
    .option('--json', "Print the SDK's page as JSON")
    .action(async (options: { limit?: string; before?: string; json?: boolean }) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingInvoices(context, presenter).execute(options);
      });
    });

  return command;
}
