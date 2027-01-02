import type { LocalEventDelivery } from '@walde.ai/sdk';

import { printableText } from '@/cli/domain/utils/terminal-text';
import type { EventEmitDocument, IEventEmitPresenter } from '@/cli/domain/ports/presenters/i-event-emit-presenter';

/** One delivery as a line states it, as the dev server's own log does. */
export function describeDelivery(delivery: LocalEventDelivery): string {
  const { outcome } = delivery;
  if (outcome.kind === 'succeeded') {
    return `succeeded in ${outcome.durationMs} ms`;
  }
  if (outcome.kind === 'rejected' || outcome.kind === 'failed') {
    return `${outcome.kind}: ${outcome.message}${delivery.deadLetter !== undefined ? ` — saved to ${delivery.deadLetter}` : ''}`;
  }
  if (outcome.kind === 'misconfigured') {
    return `misconfigured (${outcome.reason}): ${outcome.message}`;
  }
  return `${outcome.kind}: ${outcome.message}`;
}

/**
 * The human presenter of `walde event emit`:
 *
 * ```text
 * Published lead.created (event 94d1b0f2-1c1e-4a3a-9d0b-2f3f6c7c8e9a) to 1 task
 *   sync-crm/on-lead  succeeded in 8 ms
 * ```
 *
 * One line per subscriber with its outcome; the exit code is 0 whatever a
 * subscriber's outcome is, as a publish's success never depends on a
 * subscriber. The outcome document is the one `walde task run` answers.
 */
export class EventEmitPresenterV1 implements IEventEmitPresenter {
  presentPublished(document: EventEmitDocument): void {
    console.log(`Published ${document.name} (event ${document.eventId}) to ${document.delivered.length} ${document.delivered.length === 1 ? 'task' : 'tasks'}`);
    for (const delivery of document.delivered) {
      console.log(`  ${delivery.task}/${delivery.triggerId}  ${describeDelivery(delivery)}`);
    }
    for (const { workflow, caseReference } of document.started ?? []) {
      console.log(`Started ${printableText(workflow)} on case #${caseReference}`);
    }
    process.exitCode = 0;
  }

  presentUnknownEvent(message: string): void {
    console.error(message);
    process.exitCode = 1;
  }

  presentDevNotRunning(message: string): void {
    console.error(message);
    process.exitCode = 1;
  }
}
