import { triggerRunExitCodeOf } from '@walde.ai/sdk';
import type { TriggerRunDocument } from '@walde.ai/sdk';

import type { ITriggerRunPresenter } from '@/cli/domain/ports/presenters/i-trigger-run-presenter';

/**
 * The JSON twin of the trigger run presenter, for `--format json`: the
 * outcome document of the run on one line, as
 * `{"task":"nightly-digest","triggerId":"schedule","outcome":{"kind":"succeeded","durationMs":12}}`,
 * with `deadLetter` beside it when a refusal was saved; a refusal of the
 * dev server as `{"error":"..."}`. The exit code follows the outcome.
 */
export class TriggerRunPresenterJson implements ITriggerRunPresenter {
  presentRun(document: TriggerRunDocument): void {
    console.log(JSON.stringify({
      task: document.task,
      triggerId: document.triggerId,
      ...(document.triggerKind !== undefined ? { triggerKind: document.triggerKind } : {}),
      outcome: document.outcome,
      ...(document.deadLetter !== undefined ? { deadLetter: document.deadLetter } : {}),
    }));
    process.exitCode = triggerRunExitCodeOf(document.outcome);
  }

  presentUnknownTrigger(message: string): void {
    console.log(JSON.stringify({ error: message }));
    process.exitCode = 1;
  }

  presentDevNotRunning(message: string): void {
    console.log(JSON.stringify({ error: message }));
    process.exitCode = 1;
  }
}
