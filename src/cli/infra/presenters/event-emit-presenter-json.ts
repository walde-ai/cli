import type { EventEmitDocument, IEventEmitPresenter } from '@/cli/domain/ports/presenters/i-event-emit-presenter';

/**
 * The JSON twin of the event emit presenter, for `--format json`:
 * `{"name":"lead.created","eventId":"...","delivered":[{"task":"sync-crm","triggerId":"on-lead","outcome":{...}}]}`,
 * and a refusal as `{"error":"..."}`. The exit code follows the human one.
 */
export class EventEmitPresenterJson implements IEventEmitPresenter {
  presentPublished(document: EventEmitDocument): void {
    console.log(JSON.stringify({ name: document.name, eventId: document.eventId, delivered: document.delivered }));
    process.exitCode = 0;
  }

  presentUnknownEvent(message: string): void {
    console.log(JSON.stringify({ error: message }));
    process.exitCode = 1;
  }

  presentDevNotRunning(message: string): void {
    console.log(JSON.stringify({ error: message }));
    process.exitCode = 1;
  }
}
