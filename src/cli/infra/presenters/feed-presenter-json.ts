import type { LocalFeedMessageDocument, LocalFeedPublishDocument } from '@walde.ai/sdk';

import { FeedPresenterV1 } from './feed-presenter-v1';

/**
 * The presenter of `walde feed publish` and `walde feed listen` under
 * `--format json`: one document per line on stdout, and nothing else there,
 * so a script reads the output line by line.
 */
export class FeedPresenterJson extends FeedPresenterV1 {
  override presentListening(): void {
    // The first line of stdout is the first message.
  }

  override presentMessage({ id, publishedAt, params, message }: LocalFeedMessageDocument): void {
    console.log(JSON.stringify({ id, publishedAt, params, message }));
  }

  override presentPublished(_feed: string, { id, publishedAt, subscriptions }: LocalFeedPublishDocument): void {
    console.log(JSON.stringify({ id, publishedAt, subscriptions }));
  }
}
