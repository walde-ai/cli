import Table from 'cli-table3';

import type { LocalFeedMessageDocument, LocalFeedPublishDocument, SiteFeed } from '@walde.ai/sdk';

import type { IFeedPresenter } from '@/cli/domain/ports/presenters/i-feed-presenter';
import { CliTheme } from './cli-theme';

const BORDERLESS_TABLE_CHARS = {
  top: '',
  'top-mid': '',
  'top-left': '',
  'top-right': '',
  bottom: '',
  'bottom-mid': '',
  'bottom-left': '',
  'bottom-right': '',
  left: '',
  'left-mid': '',
  mid: '',
  'mid-mid': '',
  right: '',
  'right-mid': '',
  middle: '',
};

const TABLE_STYLE = { head: [], border: [], 'padding-left': 0, 'padding-right': 2 };

const AUTHORIZE_CELLS: Readonly<Record<SiteFeed['authorize'], string>> = {
  none: '-',
  'any-params': 'any params',
  method: 'method',
};

/** The AUDIENCE cell. The registry keeps no group and no user, so a rule limited to some reads as signed in. */
function audienceOf(feed: SiteFeed): string {
  if (feed.mode === 'public') {
    return 'public';
  }
  return `${feed.mode === 'optional' ? 'anyone, user known' : 'signed in'} (${feed.pools.join(', ')})`;
}

/** The human presenter of the `walde feed` commands. */
export class FeedPresenterV1 implements IFeedPresenter {
  presentFeedCreated(input: { name: string; fileName: string; className: string }): void {
    console.log(`✓ Created feed '${input.name}'`);
    console.log(`  Feed:  ${input.fileName}`);
    console.log(`  Class: ${input.className}`);
  }

  presentFeeds(feeds: readonly SiteFeed[]): void {
    if (feeds.length === 0) {
      console.log(CliTheme.soft('No feeds found.'));
      return;
    }
    const table = new Table({
      head: ['NAME', 'AUDIENCE', 'PARAMETERS', 'AUTHORIZE'].map((heading): string => CliTheme.accent(heading)),
      style: TABLE_STYLE,
      chars: BORDERLESS_TABLE_CHARS,
    });
    for (const feed of feeds) {
      table.push([feed.name, audienceOf(feed), feed.parameters ? 'yes' : 'no', AUTHORIZE_CELLS[feed.authorize]].map((cell): string => CliTheme.body(cell)));
    }
    console.log(table.toString());
  }

  presentListening(feed: string): void {
    console.log(`Listening to ${feed} on walde dev. Press Ctrl+C to stop.`);
  }

  presentMessage(message: LocalFeedMessageDocument): void {
    console.log(`${message.publishedAt}  ${JSON.stringify(message.params)}  ${JSON.stringify(message.message)}`);
  }

  presentPublished(feed: string, published: LocalFeedPublishDocument): void {
    console.log(`Published ${feed} (message ${published.id}) to ${published.subscriptions} ${published.subscriptions === 1 ? 'subscription' : 'subscriptions'}`);
  }

  presentError(message: string): void {
    console.error(CliTheme.error(`✗ Error: ${message}`));
    process.exitCode = 1;
  }
}
