import type { LocalFeedMessageDocument, LocalFeedPublishDocument, SiteFeed } from '@walde.ai/sdk';

/** The output of the `walde feed` commands. A refusal is a `UserError`, which the runtime prints on stderr with the exit code 1. */
export interface IFeedPresenter {
  presentFeedCreated(input: { name: string; fileName: string; className: string }): void;
  presentFeeds(feeds: readonly SiteFeed[]): void;
  /** `walde feed listen` reached the dev server, and prints what follows as it arrives. */
  presentListening(feed: string): void;
  presentMessage(message: LocalFeedMessageDocument): void;
  presentPublished(feed: string, published: LocalFeedPublishDocument): void;
  /** A failure of the API. */
  presentError(message: string): void;
}
