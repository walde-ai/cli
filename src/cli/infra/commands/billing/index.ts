import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';

import { withCommonOptions } from '../common-options';
import { createBillingAutoTopUpCommand } from './auto-top-up';
import { createBillingBuyCommand } from './buy';
import { createBillingCancelCommand } from './cancel';
import { createBillingInvoiceCommand } from './invoice';
import { createBillingInvoicesCommand } from './invoices';
import { createBillingKeepCommand } from './keep';
import { createBillingPlanCommand } from './plan';
import { createBillingPayCommand } from './pay';
import { createBillingPlansCommand } from './plans';
import { createBillingStatusCommand } from './status';

export type BillingCommandGroupDependencies = BillingCommandDependencies;

/**
 * Creates the `billing` command group: the signed-in tenant's plan, credits,
 * and invoices (spec issues/2026-12-19-stripe-billing, spec-02). Card entry
 * and the bank's confirmation stay in the hub.
 *
 *   - `billing status`               — the plan, the renewal, the credits, the card
 *   - `billing plans`                — the plans, the one in force marked
 *   - `billing plan <productId>`     — subscribe, upgrade now, or downgrade at the renewal
 *   - `billing cancel` / `keep`      — end the plan at the renewal, or undo a scheduled change
 *   - `billing buy <quantity>`       — buy whole credits with the saved card
 *   - `billing invoices` / `invoice` — the paid invoices, and one invoice's PDF address
 *   - `billing auto-top-up` [`set` | `on` | `off`] — buy credits when they run low (spec-03)
 *   - `billing pay`                  — pay what is overdue; an overdue renewal restarts the plan (spec-04)
 */
export function createBillingCommandGroup(deps: BillingCommandGroupDependencies): Command {
  const command = new Command('billing');

  command.description("Manage the account's plan, credits, and invoices (account owners only)");
  command.addCommand(withCommonOptions(createBillingStatusCommand(deps)));
  command.addCommand(withCommonOptions(createBillingPlansCommand(deps)));
  command.addCommand(withCommonOptions(createBillingPlanCommand(deps)));
  command.addCommand(withCommonOptions(createBillingCancelCommand(deps)));
  command.addCommand(withCommonOptions(createBillingKeepCommand(deps)));
  command.addCommand(withCommonOptions(createBillingBuyCommand(deps)));
  command.addCommand(withCommonOptions(createBillingInvoicesCommand(deps)));
  command.addCommand(withCommonOptions(createBillingInvoiceCommand(deps)));
  command.addCommand(withCommonOptions(createBillingAutoTopUpCommand(deps)));
  command.addCommand(withCommonOptions(createBillingPayCommand(deps)));

  return command;
}
