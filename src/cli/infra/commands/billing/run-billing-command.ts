import { WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import {
  BillingCommandContext,
  BillingCommandDependencies,
  DEFAULT_BILLING_HUB_URL,
  openBillingContext,
} from '@/cli/domain/interactors/billing-command-context';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { Runtime } from '@/cli/infra/runtime';

/**
 * Runs a `walde billing` interactor: a user error or an SDK error prints
 * `Error: <message>` (with the environment's hub address where the user must
 * act in the hub) and exits 1; anything else goes to the runtime.
 */
export async function runBillingCommand(
  deps: BillingCommandDependencies,
  run: (context: BillingCommandContext, presenter: IBillingPresenter) => Promise<void>,
  presenter: IBillingPresenter = PresenterFactory.createBillingPresenter(),
): Promise<void> {
  await new Runtime().run(async () => {
    let hubUrl = DEFAULT_BILLING_HUB_URL;
    try {
      const context = await openBillingContext(deps);
      hubUrl = context.hubUrl;
      await run(context, presenter);
    } catch (error) {
      if (error instanceof UserError || error instanceof WaldeError) {
        presenter.presentError(error, hubUrl);
        return;
      }
      throw error;
    }
  });
}
