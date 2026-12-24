import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SiteFeed } from '@walde.ai/sdk';

import { FeedPresenterJson } from '../feed-presenter-json';
import { FeedPresenterV1 } from '../feed-presenter-v1';

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

const MESSAGE = { id: 'm-1', publishedAt: '2026-12-22T10:15:30.123Z', params: { orderId: 'o-42' }, message: { status: 'shipped' } };
const PUBLISHED = { id: '3f0c9d1e-6a0b-4a57-9a35-0f6f7f0d2b11', publishedAt: '2026-12-22T10:15:30.123Z', subscriptions: 2 };

describe('the presenters of walde feed', () => {
  let out: string[];
  let errors: string[];

  beforeEach(() => {
    out = [];
    errors = [];
    process.exitCode = undefined;
    const record = (lines: string[]) => (text: string): void => {
      lines.push(...text.replace(ANSI, '').split('\n').map((line) => line.trimEnd()));
    };
    vi.spyOn(console, 'log').mockImplementation(record(out));
    vi.spyOn(console, 'error').mockImplementation(record(errors));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  describe('FeedPresenterV1', () => {
    const presenter = new FeedPresenterV1();

    it('prints the file and the class of a created feed', () => {
      presenter.presentFeedCreated({ name: 'OrderStatus', fileName: 'dev/cloud/src/feeds/order-status.ts', className: 'OrderStatus' });
      expect(out).toEqual(["✓ Created feed 'OrderStatus'", '  Feed:  dev/cloud/src/feeds/order-status.ts', '  Class: OrderStatus']);
    });

    it('prints who may listen to each feed of a site', () => {
      const feeds: SiteFeed[] = [
        { name: 'announcements', mode: 'public', pools: [], parameters: false, authorize: 'none' },
        { name: 'live-prices', mode: 'optional', pools: ['customers', 'staff'], parameters: false, authorize: 'none' },
        { name: 'order-status', mode: 'required', pools: ['customers'], parameters: true, authorize: 'method' },
        { name: 'team-board', mode: 'required', pools: ['staff'], parameters: true, authorize: 'any-params' },
      ];
      presenter.presentFeeds(feeds);
      expect(out).toEqual([
        'NAME           AUDIENCE                               PARAMETERS  AUTHORIZE',
        'announcements  public                                 no          -',
        'live-prices    anyone, user known (customers, staff)  no          -',
        'order-status   signed in (customers)                  yes         method',
        'team-board     signed in (staff)                      yes         any params',
      ]);
    });

    it('prints a sentence for a site without feeds, on stdout', () => {
      presenter.presentFeeds([]);
      expect(out).toEqual(['No feeds found.']);
      expect(errors).toEqual([]);
      expect(process.exitCode).toBeUndefined();
    });

    it('prints a line when it listens, and one for each message', () => {
      presenter.presentListening('order-status');
      presenter.presentMessage(MESSAGE);
      expect(out).toEqual([
        'Listening to order-status on walde dev. Press Ctrl+C to stop.',
        '2026-12-22T10:15:30.123Z  {"orderId":"o-42"}  {"status":"shipped"}',
      ]);
    });

    it.each([[0, 'subscriptions'], [1, 'subscription'], [2, 'subscriptions']])('counts %i %s', (subscriptions, noun) => {
      presenter.presentPublished('order-status', { ...PUBLISHED, subscriptions });
      expect(out).toEqual([`Published order-status (message ${PUBLISHED.id}) to ${subscriptions} ${noun}`]);
      expect(process.exitCode).toBeUndefined();
    });

    it('prints a failure of the API on stderr and exits 1', () => {
      presenter.presentError('site/not-found: no site site-1');
      expect(errors).toEqual(['✗ Error: site/not-found: no site site-1']);
      expect(out).toEqual([]);
      expect(process.exitCode).toBe(1);
    });
  });

  it('FeedPresenterJson prints one document per line and nothing else', () => {
    const presenter = new FeedPresenterJson();
    presenter.presentListening();
    presenter.presentMessage(MESSAGE);
    presenter.presentPublished('order-status', PUBLISHED);
    expect(out).toEqual([
      '{"id":"m-1","publishedAt":"2026-12-22T10:15:30.123Z","params":{"orderId":"o-42"},"message":{"status":"shipped"}}',
      `{"id":"${PUBLISHED.id}","publishedAt":"2026-12-22T10:15:30.123Z","subscriptions":2}`,
    ]);
  });
});
