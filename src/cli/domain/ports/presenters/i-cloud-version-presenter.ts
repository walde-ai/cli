import type { BlockedExecution, ReleasedExecution, SiteVersion, SiteVersionRef } from '@walde.ai/sdk';

import type { CaseFailure } from '@/cli/domain/entities/case/case-failure';

/** What a release did to all runs of a version. */
export interface ReleaseCount {
  readonly continued: number;
  readonly held: number;
}

/**
 * The output of `walde cloud version`. It receives the texts as the platform
 * answers them, and making them safe to print is the presenter's work.
 */
export interface ICloudVersionPresenter {
  /** `--json`: one document. */
  presentJson(value: unknown): void;
  presentVersions(versions: readonly SiteVersion[]): void;
  /** `runsCommand` lists the runs that the version pauses. */
  presentBlocked(input: { readonly blocked: SiteVersion; readonly runsCommand: string }): void;
  /** `resumeCommand` continues the runs that the version paused. */
  presentUnblocked(input: { readonly unblocked: SiteVersionRef; readonly resumeCommand: string }): void;
  presentPausedRuns(input: { readonly version: SiteVersionRef; readonly runs: readonly BlockedExecution[] }): void;
  /** Without a terminal it throws, and names the flag that answers it. */
  requestMoveConfirmation(version: SiteVersionRef): Promise<boolean>;
  presentNoRunMoved(): void;
  /** `moveCommand` moves this one run by hand. */
  presentReleasedRun(input: { readonly released: ReleasedExecution; readonly moveCommand: string }): void;
  /** Ends a release. A run that stays paused makes the command fail. */
  presentReleaseCount(input: ReleaseCount & { readonly version: SiteVersionRef }): void;
  /** A refusal, which makes the command fail. */
  presentFailure(failure: CaseFailure): void;
}
