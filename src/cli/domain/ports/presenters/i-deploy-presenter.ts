import type {
  ProjectChangesPage,
  StageDeployment,
  StageDeploymentCompleted,
  StageDeploymentFailed,
  StageDeploymentsPage,
  UnconfiguredRequiredEntry,
} from '@walde.ai/sdk';

/** What `walde deploy restore` prints before it asks for the stage name. */
export interface DeployRestorePreview {
  readonly stageName: string;
  /** What the stage serves now; `null` when it has no completed deployment. */
  readonly live: { readonly changeId: string; readonly title: string } | null;
  readonly target: { readonly changeId: string; readonly title: string };
  /**
   * The changes that leave the stage: a count, `more-than-250` past five
   * pages, or `null` when the line is left out (the target is newer than the
   * live change, or nothing is live).
   */
  readonly leaving: number | 'more-than-250' | null;
}

/** One block of `walde deploy status`. */
export interface DeployStatusBlock {
  /** The stage name line that opens the block when the command names no `--target`; `null` with `--target`. */
  readonly heading: string | null;
  /** The deployment the block reads; `null` when nothing is recorded. */
  readonly deployment: StageDeployment | null;
  /** The cloud code line of a completed deployment: what its cloud code deploy changed, `none` or `unknown`. */
  readonly cloudCode: string | null;
  /**
   * The required environment entries the site holds no value for, read when
   * the block's deployment is what the stage serves now and pushed cloud
   * code; absent or empty when there are none or they were not read.
   */
  readonly unconfiguredRequired?: readonly UnconfiguredRequiredEntry[];
}

/** Output and prompts of `walde deploy list`, `restore` and `status`. */
export interface IDeployPresenter {
  /** `walde deploy list`: the change table. */
  presentChanges(projectName: string, page: ProjectChangesPage): void;
  /** `walde deploy list --target <stage>`: the stage's deployments. */
  presentStageDeployments(projectName: string, stageName: string, page: StageDeploymentsPage, liveDeploymentId: string | null): void;
  /** `--json`: an API payload as is. */
  presentJson(payload: unknown): void;
  presentRestorePreview(preview: DeployRestorePreview): void;
  /** Asks for the stage name; refuses without a terminal, naming `--yes`. */
  askStageName(): Promise<string>;
  /** `Deploying c0d4e77 to prod… `, left open for the outcome. */
  presentDeploying(changeId: string, stageName: string): void;
  /** `completed in <duration>`, then the warning of the required entries without a value, if any. */
  presentDeployCompleted(deployment: StageDeploymentCompleted, unconfiguredRequired?: readonly UnconfiguredRequiredEntry[]): void;
  /** A failed deployment, read again for its times; `null` when the read failed, then `message` is the error's. */
  presentDeployFailed(stageName: string, deploymentId: string, deployment: StageDeploymentFailed | null, message: string): void;
  presentDeployRefused(message: string): void;
  presentDeployUnknown(message: string): void;
  presentStatus(blocks: readonly DeployStatusBlock[]): void;
  /** `Error: <message>`, and the command exits 1. */
  presentError(error: Error): void;
}
