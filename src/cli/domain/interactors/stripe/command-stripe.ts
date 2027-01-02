import type { StripeConnection } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { buildDeployChain, requireDeployStage, resolveDeployProject } from '@/cli/domain/interactors/deploy-project-context';
import type { DeployProjectContext, DeployProjectDependencies } from '@/cli/domain/interactors/deploy-project-context';
import type { IStripePresenter } from '@/cli/domain/ports/presenters/i-stripe-presenter';
import { valueOf } from '@/cli/domain/utils/value-of';

export interface CommandStripeUseOptions {
  readonly project?: string;
  /** The name of the account on Stripe, or the id of the connection. */
  readonly account: string;
  readonly stage: string;
  /** Takes the live connection of the account. */
  readonly live: boolean;
  /** Answers the question that a live account asks. */
  readonly yes: boolean;
}

/** `walde stripe` for the stages of a project (spec issues/2026-12-23-stripe-connector, spec-01). */
export class CommandStripe {
  constructor(private readonly deps: DeployProjectDependencies, private readonly presenter: IStripePresenter) {}

  async status(options: { readonly project?: string; readonly json: boolean }): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const stages = valueOf(await context.walde.project({ id: context.projectId }).stripe().get().resolve());
    if (options.json) {
      this.presenter.presentStatusJson(stages);
      return;
    }
    this.presenter.presentStatus(context.projectName, stages);
  }

  /** Gives a stage an account in place of the one it has. A live one only with `--live`, and with `--yes` or a yes to the question. */
  async use(options: CommandStripeUseOptions): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const stage = requireDeployStage(context, options.stage);
    const connection = await this.findConnection(context, options);
    if (options.live && !options.yes && !await this.presenter.confirmLive(stage)) {
      this.presenter.presentDeclined();
      return;
    }
    const chain = buildDeployChain(() => context.walde.project({ id: context.projectId }).stage({ name: stage }).stripe()
      .use({ connectionId: connection.id, live: options.live }));
    valueOf(await chain.resolve());
    this.presenter.presentUsed({ stage, connection });
  }

  async release(options: { readonly project?: string; readonly stage: string }): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const stage = requireDeployStage(context, options.stage);
    const chain = buildDeployChain(() => context.walde.project({ id: context.projectId }).stage({ name: stage }).stripe().release());
    valueOf(await chain.resolve());
    this.presenter.presentReleased({ stage });
  }

  private async findConnection(context: DeployProjectContext, { account, live }: Pick<CommandStripeUseOptions, 'account' | 'live'>): Promise<StripeConnection> {
    const connections = valueOf(await context.walde.stripe().connections().list().resolve());
    if (connections.length === 0) throw new UserError('no Stripe account is connected. Run walde stripe connect.');
    const mode = live ? 'live' : 'test';
    const named = connections.filter(({ id, name }) => id === account || name === account);
    const [connection, ...others] = named.filter((candidate) => candidate.mode === mode);
    if (connection !== undefined && others.length === 0) return connection;
    if (connection !== undefined) {
      throw new UserError(`${others.length + 1} ${mode} accounts are called ${account}. Use the id of one: ${[connection, ...others].map(({ id }) => id).join(', ')}.`);
    }
    if (named.length > 0) {
      throw new UserError(live ? `${account} is connected as a test account. Leave out --live, or connect its live keys.` : `${account} is connected as a live account. Pass --live to charge real cards.`);
    }
    throw new UserError(`${account} is not a connected Stripe account. Connected: ${connections.map((one) => `${one.name} (${one.mode})`).join(', ')}.`);
  }
}
