import type { EventEmitDocument, IEventEmitPresenter } from '@/cli/domain/ports/presenters/i-event-emit-presenter';

/**
 * The JSON twin of the event emit presenter, for `--format json`:
 * `{"name":"lead.created","eventId":"...","delivered":[{"task":"sync-crm","triggerId":"on-lead","outcome":{...}}]}`,
 * and a refusal as `{"error":"..."}`. The exit code follows the human one.
 */
export class EventEmitPresenterJson implements IEventEmitPresenter {
  presentPublished(document: EventEmitDocument): void {
    const { name, eventId, delivered, started } = document;
    console.log(JSON.stringify({ name, eventId, delivered, ...(started === undefined ? {} : { started }) }));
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
