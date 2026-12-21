import { Command } from 'commander';

import type { BillingCommandDependencies } from '@/cli/domain/interactors/billing-command-context';
import { CommandBillingAutoTopUp } from '@/cli/domain/interactors/command-billing-auto-top-up';

import { withCommonOptions } from '../../common-options';
import { runBillingCommand } from '../run-billing-command';

/**
 * `walde billing auto-top-up` (spec issues/2026-12-19-stripe-billing,
 * spec-03): alone it shows the settings and the state; `set`, `on`, and
 * `off` change them. Thresholds are in credits and limits in EUR.
 */
export function createBillingAutoTopUpCommand(deps: BillingCommandDependencies): Command {
  const command = new Command('auto-top-up');

  command
    .description('Show auto top-up: buy credits with the saved card when they fall below a threshold')
    .action(async () => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingAutoTopUp(context, presenter).show();
      });
    });

  const set = new Command('set')
    .description('Set the threshold, the amount, and the monthly limit, and turn auto top-up on')
    .requiredOption('--below <credits>', 'Buy when credits fall below this many')
    .requiredOption('--buy <credits>', 'Whole credits to buy each time, 1 to 100')
    .requiredOption('--limit <eur>', 'Most to spend on top-ups in a month, in EUR including VAT')
    .action(async (options: { below: string; buy: string; limit: string }) => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingAutoTopUp(context, presenter).set(options);
      });
    });

  const on = new Command('on')
    .description('Turn auto top-up on with the stored values')
    .action(async () => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingAutoTopUp(context, presenter).on();
      });
    });

  const off = new Command('off')
    .description('Turn auto top-up off')
    .action(async () => {
      await runBillingCommand(deps, async (context, presenter) => {
        await new CommandBillingAutoTopUp(context, presenter).off();
      });
    });

  command.addCommand(withCommonOptions(set));
  command.addCommand(withCommonOptions(on));
  command.addCommand(withCommonOptions(off));
  return command;
}
