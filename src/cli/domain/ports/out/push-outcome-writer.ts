/** The step ids of `walde push`; `push` names an error outside any step. */
export type PushStepId =
  | 'cloud-install'
  | 'user-pools'
  | 'cloud-typecheck'
  | 'ui-build'
  | 'cloud-push'
  | 'ui-push'
  | 'cache-invalidate'
  | 'push';

/**
 * How one `walde push` ended, as the deploy container reads it: the failed
 * step and its message, whether Pushing UI completed, and the cloud code
 * deploy the push started.
 */
export interface PushOutcome {
  readonly state: 'completed' | 'failed';
  readonly step: PushStepId | null;
  readonly message: string | null;
  readonly uiPublished: boolean;
  readonly cloudDeployId: string | null;
}

/** Records the outcome of a `walde push` for the process that ran it. */
export interface IPushOutcomeWriter {
  write(outcome: PushOutcome): Promise<void>;
}
