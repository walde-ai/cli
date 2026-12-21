import type { TriggerRunDocument } from '@walde.ai/sdk';

/**
 * What `walde task run` answers: the outcome of one delivered trigger, and
 * the two refusals the dev server composes. A presenter sets the exit code
 * a run asks for: 0 when the task succeeded, 1 otherwise.
 */
export interface ITriggerRunPresenter {
  presentRun(document: TriggerRunDocument): void;
  /** The workspace declares neither the task nor the trigger; the message names what it does declare. */
  presentUnknownTrigger(message: string): void;
  /** No `walde dev` listens on the port; the message names the port and the command. */
  presentDevNotRunning(message: string): void;
}
