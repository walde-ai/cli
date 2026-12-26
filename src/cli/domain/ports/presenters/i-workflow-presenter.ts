import type { StartedExecution } from '@walde.ai/sdk';

export interface IWorkflowPresenter {
  /** The run that a start began or, for a repeated one, had begun; as JSON alone when `json` is set. */
  presentStarted(input: { workflow: string; started: StartedExecution; json: boolean }): void;
  /** The clock of a local case moved to `skippedTo`, where the wait of `step` ended. */
  presentSkipped(input: { name: string; skippedTo: string; step: string }): void;
  /** The question of a local case was answered in place of `person`. */
  presentAnswered(input: { name: string; step: string; person: string }): void;
  /** A refusal, as the API worded it: exit code 1. */
  presentError(message: string): void;
}
