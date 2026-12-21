import { triggerRunExitCodeOf } from '@walde.ai/sdk';
import type { TriggerRunDocument } from '@walde.ai/sdk';

import type { ITriggerRunPresenter } from '@/cli/domain/ports/presenters/i-trigger-run-presenter';

/** The outcome of a run as one line states it, as the dev server's own log does. */
function describeOutcome(document: TriggerRunDocument): string {
  const { outcome } = document;
  if (outcome.kind === 'succeeded') {
    return `succeeded in ${outcome.durationMs} ms`;
  }
  if (outcome.kind === 'rejected' || outcome.kind === 'failed') {
    return `${outcome.kind}: ${outcome.message}${document.deadLetter !== undefined ? ` — saved to ${document.deadLetter}` : ''}`;
  }
  if (outcome.kind === 'misconfigured') {
    return `misconfigured (${outcome.reason}): ${outcome.message}`;
  }
  return `${outcome.kind}: ${outcome.message}`;
}

/**
 * The human presenter of `walde task run`:
 *
 * ```text
 * nightly-digest/schedule (schedule): succeeded in 12 ms
 * data-retention/purge (schedule): rejected: Invalid input: olderThanDays (Expected number, received string) — saved to dev/cloud/.walde/dead-letters/data-retention/purge.jsonl
 * sync-crm/on-lead (event): succeeded in 9 ms
 * ```
 */
export class TriggerRunPresenterV1 implements ITriggerRunPresenter {
  presentRun(document: TriggerRunDocument): void {
    console.log(`${document.task}/${document.triggerId} (${document.triggerKind ?? 'schedule'}): ${describeOutcome(document)}`);
    process.exitCode = triggerRunExitCodeOf(document.outcome);
  }

  presentUnknownTrigger(message: string): void {
    console.error(message);
    process.exitCode = 1;
  }

  presentDevNotRunning(message: string): void {
    console.error(message);
    process.exitCode = 1;
  }
}
