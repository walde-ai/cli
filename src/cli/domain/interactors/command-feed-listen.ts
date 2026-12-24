import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IFeedPresenter } from '@/cli/domain/ports/presenters/i-feed-presenter';
import { parseJsonObject } from './parse-json-object';

export interface CommandFeedListenOptions {
  feed: string;
  /** JSON, the parameters of the one stream to listen to; every stream of the feed without it. */
  params?: string;
  /** The port `walde dev` serves on. */
  port: number;
  /** Ends the listening. */
  signal: AbortSignal;
}

/**
 * `walde feed listen <feed>`: prints every message published to a feed of
 * the running `walde dev` until its signal ends it. It reads the
 * developer's own machine, so the feed's rule and `authorize` do not apply.
 */
export class CommandFeedListen {
  constructor(private readonly presenter: IFeedPresenter) {}

  async execute(options: CommandFeedListenOptions): Promise<void> {
    const params = options.params === undefined ? null : parseJsonObject(options.params);
    if (options.params !== undefined && params === null) {
      throw new UserError(`walde feed listen requires --params to be a JSON object; received "${options.params}".`);
    }
    const ended = await MakeWaldeWorkspace()
      .localFeeds({ port: options.port })
      .listen({
        feed: options.feed,
        params,
        onListening: () => this.presenter.presentListening(options.feed),
        onMessage: (message) => this.presenter.presentMessage(message),
        signal: options.signal,
      })
      .resolve();
    if (ended.isErr()) {
      throw new UserError(ended.unwrapErr().message);
    }
  }
}
