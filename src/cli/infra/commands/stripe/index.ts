import { Command } from 'commander';

import { type CredentialsProvider, FileWorkspaceConfigRepo, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { defaultStdinReader } from '@/cli/domain/interactors/command-env-set';
import { CommandStripe } from '@/cli/domain/interactors/stripe/command-stripe';
import { CommandStripeConnect } from '@/cli/domain/interactors/stripe/command-stripe-connect';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IStripePresenter } from '@/cli/domain/ports/presenters/i-stripe-presenter';
import { withCommonOptions } from '@/cli/infra/commands/common-options';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { Runtime } from '@/cli/infra/runtime';

export type StripeCommandGroupDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
};

const PROJECT_OPTION = ['--project <projectId>', 'Project identifier (default: the walde.json workspace)'] as const;

/**
 * Creates the `stripe` command group: your own Stripe accounts and the stages
 * that use them (spec issues/2026-12-23-stripe-connector).
 *
 *   - `stripe connect`  — connect an account with its API keys
 *   - `stripe use`      — give a stage an account
 *   - `stripe release`  — take the account from a stage
 *   - `stripe status`   — the account of each stage
 */
export function createStripeCommandGroup(deps: StripeCommandGroupDependencies): Command {
  const connect = new Command('connect')
    .description('Connect a Stripe account with its API keys, or give a connected one new keys')
    .option('--from-stdin', 'Read the two keys from standard input, one on each line: the secret or restricted key, then the publishable key')
    .action(async ({ fromStdin }: { fromStdin?: boolean }) => {
      await runStripeCommand(async (presenter) => (
        await new CommandStripeConnect({ ...deps, stdin: defaultStdinReader }, presenter).execute({ fromStdin: fromStdin === true })));
    });
  const use = new Command('use')
    .description('Give a stage one of your connected Stripe accounts')
    .argument('<account>', 'The name of the account, or the id that status --json prints')
    .requiredOption('--target <stageName>', 'Project stage that takes payments with it')
    .option('--live', 'Use the live account, which charges real cards')
    .option('--yes', 'Do not ask before a stage charges real cards')
    .option(...PROJECT_OPTION)
    .action(async (account: string, { target, live, yes, project }: { target: string; live?: boolean; yes?: boolean; project?: string }) => {
      await runStripe(deps, async (command) => await command.use({ account, stage: target, live: live === true, yes: yes === true, project }));
    });
  const release = new Command('release')
    .description('Take the Stripe account from a stage; it stays connected')
    .requiredOption('--target <stageName>', 'Project stage that uses it')
    .option(...PROJECT_OPTION)
    .action(async ({ target, project }: { target: string; project?: string }) => {
      await runStripe(deps, async (command) => await command.release({ stage: target, project }));
    });
  const status = new Command('status')
    .description('The Stripe account of each stage')
    .option(...PROJECT_OPTION)
    .option('--json', 'Print the stages as JSON')
    .action(async ({ project, json }: { project?: string; json?: boolean }) => {
      await runStripe(deps, async (command) => await command.status({ project, json: json === true }));
    });

  return new Command('stripe')
    .description('Connect your own Stripe accounts and choose which one each stage uses')
    .addCommand(withCommonOptions(connect))
    .addCommand(withCommonOptions(use))
    .addCommand(withCommonOptions(release))
    .addCommand(withCommonOptions(status));
}

async function runStripe(deps: StripeCommandGroupDependencies, run: (command: CommandStripe) => Promise<void>): Promise<void> {
  await runStripeCommand(async (presenter) => await run(new CommandStripe({ ...deps, workspaceLookup: new FileWorkspaceConfigRepo() }, presenter)));
}

/** A user error or an SDK error prints `Error: <sentence>` and exits 1; anything else goes to the runtime. */
async function runStripeCommand(run: (presenter: IStripePresenter) => Promise<void>): Promise<void> {
  const presenter = PresenterFactory.createStripePresenter();
  await new Runtime().run(async () => {
    try {
      await run(presenter);
    } catch (error) {
      if (!(error instanceof UserError || error instanceof WaldeError)) throw error;
      presenter.presentError(error);
    }
  });
}
