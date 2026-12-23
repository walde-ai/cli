import { WaldeDeployError } from '@walde.ai/sdk';
import type { ProjectChange, StageDeployment } from '@walde.ai/sdk';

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
import { DeployRestorePreview, IDeployPresenter } from '@/cli/domain/ports/presenters/i-deploy-presenter';

/** The pages of 50 changes the restore preview reads at most to count what leaves the stage. */
export const DEPLOY_RESTORE_COUNT_PAGES = 5;
const DEPLOY_RESTORE_COUNT_PAGE_SIZE = 50;

export interface CommandDeployRestoreOptions {
  readonly changeId: string;
  readonly project?: string;
  readonly target?: string;
  /** Skips the stage name confirmation. */
  readonly yes?: boolean;
}

/**
 * `walde deploy restore <commit> --target <stage>`: deploys a recorded change
 * to a stage, as Restore and Deploy do in the hub. It prints what the stage
 * serves and will serve and how many changes leave it, asks for the stage
 * name unless `--yes`, then waits for the outcome. A refused or failed
 * deployment exits 1.
 */
export class CommandDeployRestore {
  constructor(
    private readonly deps: DeployProjectDependencies,
    private readonly presenter: IDeployPresenter,
  ) {}

  async execute(options: CommandDeployRestoreOptions): Promise<void> {
    if (options.target === undefined) {
      throw new UserError('walde deploy restore needs --target <stage>.');
    }
    const context = await resolveDeployProject(this.deps, options.project);
    const stageName = requireDeployStage(context, options.target);
    const project = context.walde.project({ id: context.projectId });

    const target = await buildDeployChain(() => project.change({ changeId: options.changeId })).get().resolve();
    if (target.isErr()) {
      throw new UserError(target.unwrapErr().message);
    }
    const live = await project.stage({ name: stageName }).deployment().status().resolve();
    let liveDeployment: StageDeployment | null = null;
    if (live.isOk()) {
      liveDeployment = live.unwrap();
    } else if (!isNothingLive(live.unwrapErr())) {
      throw new UserError(live.unwrapErr().message);
    }

    const preview: DeployRestorePreview = {
      stageName,
      live: liveDeployment === null ? null : { changeId: liveDeployment.changeId, title: liveDeployment.title },
      target: { changeId: target.unwrap().changeId, title: target.unwrap().title },
      leaving: liveDeployment === null ? null : await this.countLeaving(context, liveDeployment.changeId, target.unwrap()),
    };
    this.presenter.presentRestorePreview(preview);

    if (options.yes !== true) {
      const typed = (await this.presenter.askStageName()).trim();
      if (typed !== stageName) {
        throw new UserError(`The name does not match ${stageName}. Nothing was deployed.`);
      }
    }

    this.presenter.presentDeploying(target.unwrap().changeId, stageName);
    const deployed = await project.stage({ name: stageName }).deploy({ changeId: target.unwrap().changeId }).resolve();
    if (deployed.isOk()) {
      const completed = deployed.unwrap();
      const unconfigured = completed.cloudDeployId === null ? [] : await readUnconfiguredRequired(context, completed.siteId);
      this.presenter.presentDeployCompleted(completed, unconfigured);
      return;
    }
    const error = deployed.unwrapErr();
    if (!(error instanceof WaldeDeployError)) {
      this.presenter.presentDeployUnknown(error.message);
      return;
    }
    switch (error.outcome) {
      case 'refused':
        this.presenter.presentDeployRefused(error.message);
        return;
      case 'failed': {
        const reread = await project.stage({ name: stageName }).deployment({ deploymentId: error.deploymentId }).status().resolve();
        const failed = reread.isOk() ? reread.unwrap() : null;
        this.presenter.presentDeployFailed(stageName, error.deploymentId, failed?.state === 'failed' ? failed : null, error.message);
        return;
      }
      default:
        this.presenter.presentDeployUnknown(error.message);
    }
  }

  /**
   * The changes of the list, newest first, that are newer than the target
   * and not newer than the live change: `null` when the target is newer than
   * the live change (or either is not found), `more-than-250` when the
   * target is past five pages of 50.
   */
  private async countLeaving(
    context: DeployProjectContext,
    liveChangeId: string,
    target: ProjectChange,
  ): Promise<DeployRestorePreview['leaving']> {
    let liveIndex: number | null = null;
    let seen = 0;
    let before: string | undefined;
    for (let page = 0; page < DEPLOY_RESTORE_COUNT_PAGES; page++) {
      const listed = await context.walde.project({ id: context.projectId }).changes()
        .list({ limit: DEPLOY_RESTORE_COUNT_PAGE_SIZE, ...(before !== undefined ? { before } : {}) }).resolve();
      if (listed.isErr()) {
        throw new UserError(listed.unwrapErr().message);
      }
      const { changes, nextBefore } = listed.unwrap();
      for (const change of changes) {
        if (change.changeId === liveChangeId) {
          liveIndex = seen;
        }
        if (change.changeId === target.changeId) {
          return liveIndex === null ? null : seen - liveIndex;
        }
        seen += 1;
      }
      if (nextBefore === null) {
        return null;
      }
      before = nextBefore;
    }
    return liveIndex === null ? null : 'more-than-250';
  }
}
