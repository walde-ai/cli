import { renderCloudDeployChanges } from '@walde.ai/sdk';
import type { StageDeployment, UnconfiguredRequiredEntry, WaldeError, Result } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import {
  buildDeployChain,
  DeployProjectContext,
  DeployProjectDependencies,
  isNothingLive,
  readUnconfiguredRequired,
  requireDeployStage,
  resolveDeployProject,
} from '@/cli/domain/interactors/deploy-project-context';
import { DeployStatusBlock, IDeployPresenter } from '@/cli/domain/ports/presenters/i-deploy-presenter';

/** A deployment id: a ULID, 26 characters of Crockford's base 32. */
const DEPLOYMENT_ID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

export interface CommandDeployStatusOptions {
  /** A commit (4 to 40 hexadecimal characters) or a deployment id; absent reads what the stage shows now. */
  readonly ref?: string;
  readonly project?: string;
  readonly target?: string;
}

/**
 * `walde deploy status [--target <stage>] [<commit|deploymentId>]`: what a
 * stage shows now, a change's latest deployment there, or one deployment.
 * Without `--target` it prints one block per stage. Any recorded state exits 0.
 */
export class CommandDeployStatus {
  constructor(
    private readonly deps: DeployProjectDependencies,
    private readonly presenter: IDeployPresenter,
  ) {}

  async execute(options: CommandDeployStatusOptions): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const stageNames = options.target === undefined ? context.stageNames : [requireDeployStage(context, options.target)];
    const changeDeployments = options.ref !== undefined && !DEPLOYMENT_ID_PATTERN.test(options.ref)
      ? await this.changeDeployments(context, options.ref)
      : null;

    const blocks: DeployStatusBlock[] = [];
    for (const stageName of stageNames) {
      const deployment = await this.read(context, stageName, options.ref, changeDeployments);
      blocks.push({
        heading: options.target === undefined ? stageName : null,
        deployment,
        cloudCode: deployment?.state === 'completed' ? await this.cloudCodeLine(context, deployment) : null,
        unconfiguredRequired: await this.unconfiguredRequired(context, stageName, options.ref, deployment),
      });
    }
    this.presenter.presentStatus(blocks);
  }

  /** The deployment ids of a change's cells, by stage. */
  private async changeDeployments(context: DeployProjectContext, changeId: string): Promise<Record<string, string>> {
    const change = await buildDeployChain(() => context.walde.project({ id: context.projectId }).change({ changeId })).get().resolve();
    if (change.isErr()) {
      throw new UserError(change.unwrapErr().message);
    }
    return Object.fromEntries(Object.entries(change.unwrap().deployments).map(([stage, cell]) => [stage, cell.deploymentId]));
  }

  private async read(
    context: DeployProjectContext,
    stageName: string,
    ref: string | undefined,
    changeDeployments: Record<string, string> | null,
  ): Promise<StageDeployment | null> {
    const stage = context.walde.project({ id: context.projectId }).stage({ name: stageName });
    let read: Result<StageDeployment, WaldeError>;
    if (ref === undefined) {
      read = await stage.deployment().status().resolve();
    } else {
      const deploymentId = changeDeployments === null ? ref : changeDeployments[stageName];
      if (deploymentId === undefined) {
        return null;
      }
      read = await stage.deployment({ deploymentId }).status().resolve();
    }
    if (read.isOk()) {
      return read.unwrap();
    }
    if (isNothingLive(read.unwrapErr())) {
      return null;
    }
    throw new UserError(read.unwrapErr().message);
  }

  /**
   * The required environment entries the stage's site holds no value for,
   * when the deployment pushed cloud code and is what the stage serves now:
   * the site's environment describes the cloud code the stage runs, so an
   * older deployment's block would warn about declarations it never made.
   */
  private async unconfiguredRequired(
    context: DeployProjectContext,
    stageName: string,
    ref: string | undefined,
    deployment: StageDeployment | null,
  ): Promise<readonly UnconfiguredRequiredEntry[]> {
    if (deployment?.state !== 'completed' || deployment.cloudDeployId === null) {
      return [];
    }
    if (ref !== undefined) {
      const live = await context.walde.project({ id: context.projectId }).stage({ name: stageName }).deployment().status().resolve();
      if (live.isErr() || live.unwrap().deploymentId !== deployment.deploymentId) {
        return [];
      }
    }
    return await readUnconfiguredRequired(context, deployment.siteId);
  }

  /** What the deployment's cloud code deploy changed, as `walde cloud deploy status` reads it. */
  private async cloudCodeLine(context: DeployProjectContext, deployment: StageDeployment & { state: 'completed' }): Promise<string> {
    if (deployment.cloudDeployId === null) {
      return 'none';
    }
    const status = await context.walde.site({ id: deployment.siteId }).deploy({ deployId: deployment.cloudDeployId }).status().resolve();
    if (status.isErr() || status.unwrap().changes === undefined) {
      return 'unknown';
    }
    return renderCloudDeployChanges(status.unwrap().changes!);
  }
}
