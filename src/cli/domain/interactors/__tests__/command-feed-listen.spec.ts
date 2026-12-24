import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import { CommandFeedListen, type CommandFeedListenOptions } from '../command-feed-listen';
import { FeedRouteServer, fakeFeedPresenter } from './feed-command-fakes';

const MESSAGE = { id: 'm-1', publishedAt: '2026-12-22T10:15:30.123Z', params: { orderId: 'o-42' }, message: { status: 'shipped' } };

describe('CommandFeedListen', () => {
  const presenter = fakeFeedPresenter();
  let server: FeedRouteServer;
  let stop: AbortController;

  beforeEach(async () => {
    vi.clearAllMocks();
    stop = new AbortController();
    server = new FeedRouteServer();
    await server.start();
  });

  afterEach(async () => {
    await server.stop();
  });

  async function listen(options: Partial<CommandFeedListenOptions> = {}): Promise<void> {
    await new CommandFeedListen(presenter).execute({ feed: 'order-status', port: server.port, signal: stop.signal, ...options });
  }

  it('presents every message of the feed until its signal ends it', async () => {
    server.stream([MESSAGE], false);
    presenter.presentMessage.mockImplementationOnce(() => stop.abort());
    await listen();

    expect(server.requests).toEqual([{ method: 'GET', url: '/_walde/dev/feeds/order-status/messages', body: '' }]);
    expect(presenter.presentListening).toHaveBeenCalledWith('order-status');
    expect(presenter.presentMessage.mock.calls).toEqual([[MESSAGE]]);
  });

  it('listens to one stream when it is given its parameters', async () => {
    server.stream([], false);
    presenter.presentListening.mockImplementationOnce(() => stop.abort());
    await listen({ params: '{"orderId":"o-42"}' });
    expect(server.requests[0].url).toBe('/_walde/dev/feeds/order-status/messages?params=%7B%22orderId%22%3A%22o-42%22%7D');
  });

  it.each(['o-42', '["o-42"]', '"o-42"', 'null'])('refuses the parameters %s before any request', async (params) => {
    await expect(listen({ params })).rejects.toThrow(new UserError(`walde feed listen requires --params to be a JSON object; received "${params}".`));
    expect(server.requests).toEqual([]);
  });

  it('says that walde dev stopped', async () => {
    server.stream([MESSAGE], true);
    await expect(listen()).rejects.toThrow(new UserError('walde dev stopped.'));
    expect(presenter.presentMessage).toHaveBeenCalledTimes(1);
  });
});
