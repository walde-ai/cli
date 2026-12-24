import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import { CommandFeedPublish, type CommandFeedPublishOptions } from '../command-feed-publish';
import { FeedRouteServer, fakeFeedPresenter } from './feed-command-fakes';

const PUBLISHED = { id: '3f0c9d1e-6a0b-4a57-9a35-0f6f7f0d2b11', publishedAt: '2026-12-22T10:15:30.123Z', subscriptions: 2 };

describe('CommandFeedPublish', () => {
  const presenter = fakeFeedPresenter();
  let server: FeedRouteServer;

  beforeEach(async () => {
    vi.clearAllMocks();
    server = new FeedRouteServer();
    server.answer = (_request, response) => response.end(JSON.stringify(PUBLISHED));
    await server.start();
  });

  afterEach(async () => {
    await server.stop();
  });

  async function publish(options: Partial<CommandFeedPublishOptions>): Promise<void> {
    await new CommandFeedPublish(presenter).execute({ feed: 'order-status', port: server.port, ...options });
  }

  it('publishes the message and presents what it came to', async () => {
    await publish({ params: '{"orderId":"o-42"}', message: '{"status":"shipped"}' });

    expect(server.requests).toEqual([{ method: 'POST', url: '/_walde/dev/feeds/order-status/messages', body: '{"params":{"orderId":"o-42"},"message":{"status":"shipped"}}' }]);
    expect(presenter.presentPublished).toHaveBeenCalledWith('order-status', PUBLISHED);
  });

  it.each([undefined, 'shipped', '["shipped"]', 'null'])('requires a message that is a JSON object: %s', async (message) => {
    await expect(publish({ message })).rejects.toThrow(new UserError('walde feed publish requires --message with the message, as a JSON object.'));
    expect(server.requests).toEqual([]);
  });

  it('refuses parameters that are no JSON object before any request', async () => {
    await expect(publish({ message: '{}', params: 'o-42' })).rejects.toThrow(new UserError('walde feed publish requires --params to be a JSON object; received "o-42".'));
    expect(server.requests).toEqual([]);
  });

  it('hands on the refusal of the dev server', async () => {
    server.refuse(400, 'params-required', "Feed 'order-status' has parameters; pass --params with a JSON object.");
    await expect(publish({ message: '{}' })).rejects.toThrow(new UserError("Feed 'order-status' has parameters; pass --params with a JSON object."));
    expect(presenter.presentPublished).not.toHaveBeenCalled();
  });
});
