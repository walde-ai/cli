import type { LocalEventDelivery, LocalEventStartedRun } from '@walde.ai/sdk';

/** What `walde event emit` published: the event, the id of the publication, and one delivery per subscribed task. */
export interface EventEmitDocument {
  readonly name: string;
  readonly eventId: string;
  readonly delivered: readonly LocalEventDelivery[];
  /** The runs that the event began. Absent from a dev server that runs no workflows. */
  readonly started?: readonly LocalEventStartedRun[];
}

/**
 * What `walde event emit` answers: the deliveries of the publication, the
 * refusal of a name nothing subscribes to, and the absence of a dev server.
 * A presenter sets the exit code: 0 after the deliveries are printed,
 * whatever each subscriber's outcome, as a publish's success never depends
 * on a subscriber; 1 for either refusal.
 */
export interface IEventEmitPresenter {
  presentPublished(document: EventEmitDocument): void;
  /** No task of the workspace subscribes to the name; the message names what it subscribes to. */
  presentUnknownEvent(message: string): void;
  /** No `walde dev` listens on the port; the message names the port and the command. */
  presentDevNotRunning(message: string): void;
}
