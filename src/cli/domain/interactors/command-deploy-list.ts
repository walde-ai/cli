import type { StageDeployment } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import {
  buildDeployChain,
  DeployProjectDependencies,
  isNothingLive,
  parseDeployLimit,
  requireDeployStage,
  resolveDeployProject,
} from '@/cli/domain/interactors/deploy-project-context';
import { IDeployPresenter } from '@/cli/domain/ports/presenters/i-deploy-presenter';

export interface CommandDeployListOptions {
  readonly project?: string;
  readonly target?: string;
  /** The raw `--limit`; absent means 20. */
  readonly limit?: string;
  /** A change id without `--target`, a deployment id with it. */
  readonly before?: string;
  readonly json?: boolean;
}

/**
 * `walde deploy list`: the project's changes newest first with one column
 * per stage, or with `--target` that stage's deployments newest first.
 * `--json` prints the API payload as is.
 */
export class CommandDeployList {
  constructor(
    private readonly deps: DeployProjectDependencies,
    private readonly presenter: IDeployPresenter,
  ) {}

  async execute(options: CommandDeployListOptions): Promise<void> {
    const limit = parseDeployLimit(options.limit);
    const context = await resolveDeployProject(this.deps, options.project);
    const project = context.walde.project({ id: context.projectId });

    if (options.target === undefined) {
      const listed = await buildDeployChain(() => project.changes().list({
        limit,
        ...(options.before !== undefined ? { before: options.before } : {}),
      })).resolve();
      if (listed.isErr()) {
        throw new UserError(listed.unwrapErr().message);
      }
      if (options.json === true) {
        this.presenter.presentJson(listed.unwrap());
        return;
      }
      this.presenter.presentChanges(context.projectName, listed.unwrap());
      return;
    }

    const stageName = requireDeployStage(context, options.target);
    const stage = project.stage({ name: stageName });
    const listed = await buildDeployChain(() => stage.deployments().list({
      limit,
      ...(options.before !== undefined ? { before: options.before } : {}),
    })).resolve();
    if (listed.isErr()) {
      throw new UserError(listed.unwrapErr().message);
    }
    if (options.json === true) {
      this.presenter.presentJson(listed.unwrap());
      return;
    }
    const live = await stage.deployment().status().resolve();
    let liveDeployment: StageDeployment | null = null;
    if (live.isOk()) {
      liveDeployment = live.unwrap();
    } else if (!isNothingLive(live.unwrapErr())) {
      throw new UserError(live.unwrapErr().message);
    }
    this.presenter.presentStageDeployments(context.projectName, stageName, listed.unwrap(), liveDeployment?.deploymentId ?? null);
  }
}
