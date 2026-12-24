import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IFeedPresenter } from '@/cli/domain/ports/presenters/i-feed-presenter';
import { parseJsonObject } from './parse-json-object';

export interface CommandFeedPublishOptions {
  feed: string;
  /** JSON, the parameters of the stream; required by a feed that has parameters. */
  params?: string;
  /** JSON, the message; required. */
  message?: string;
  /** The port `walde dev` serves on. */
  port: number;
}

/**
 * `walde feed publish <feed> --message <json>`: sends one message to a feed
 * of the running `walde dev`, checked against the feed's schemas as a
 * handler's is. It never reaches a deployed site, whose visitors would
 * receive it. A message nobody listens to is a success.
 */
export class CommandFeedPublish {
  constructor(private readonly presenter: IFeedPresenter) {}

  async execute(options: CommandFeedPublishOptions): Promise<void> {
    const message = options.message === undefined ? null : parseJsonObject(options.message);
    if (message === null) {
      throw new UserError('walde feed publish requires --message with the message, as a JSON object.');
    }
    const params = options.params === undefined ? null : parseJsonObject(options.params);
    if (options.params !== undefined && params === null) {
      throw new UserError(`walde feed publish requires --params to be a JSON object; received "${options.params}".`);
    }
    const published = await MakeWaldeWorkspace().localFeeds({ port: options.port }).publish({ feed: options.feed, params, message }).resolve();
    if (published.isErr()) {
      throw new UserError(published.unwrapErr().message);
    }
    this.presenter.presentPublished(options.feed, published.unwrap());
  }
}
