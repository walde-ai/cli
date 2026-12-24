import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MakeWaldeAdmin,
  err,
  ok,
  type CredentialsProvider,
  type Result,
  type S3ClientFactory,
  type SiteFeed,
  type WaldeAdmin,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { CommandFeedList } from '../command-feed-list';
import { fakeFeedPresenter } from './feed-command-fakes';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const FEEDS: SiteFeed[] = [{ name: 'order-status', mode: 'required', pools: ['customers'], parameters: true, authorize: 'method' }];

describe('CommandFeedList', () => {
  const site = vi.fn();

  beforeEach(() => {
    site.mockReset();
    vi.mocked(MakeWaldeAdmin).mockReturnValue({ site } as unknown as WaldeAdmin);
  });

  async function list(answer: Result<SiteFeed[], string>) {
    site.mockReturnValue({ feeds: () => ({ list: () => ({ resolve: async () => answer }) }) });
    const presenter = fakeFeedPresenter();
    const execute = vi.fn(async () => ({ siteId: 'site-1', source: 'site-id' as const }));
    await new CommandFeedList({
      credentialsProvider: {} as CredentialsProvider,
      presenter,
      workspaceConfigRepo: { findWorkspace: vi.fn(async () => null) } as unknown as WorkspaceConfigRepo,
      resolveTarget: { execute } as unknown as ResolveTarget,
      configLoader: {
        execute: async () => new Config({
          endpoint: 'https://api.walde.test',
          wsEndpoint: 'wss://ws.walde.test',
          clientId: 'client-id',
          region: 'eu-central-1',
          userPoolId: 'eu-central-1_pool',
          s3ClientFactory: {} as S3ClientFactory,
        }),
      },
    }).execute({ siteId: 'site-1', target: 'test' });
    expect(execute).toHaveBeenCalledWith({ siteIdOption: 'site-1', targetOption: 'test', workspaceConfig: undefined });
    return presenter;
  }

  it('presents the feeds of the site', async () => {
    const presenter = await list(ok(FEEDS));
    expect(site).toHaveBeenCalledWith({ id: 'site-1' });
    expect(presenter.presentFeeds).toHaveBeenCalledWith(FEEDS);
  });

  it('presents the API\'s sentence', async () => {
    const presenter = await list(err('site/not-found: no site site-1'));
    expect(presenter.presentError).toHaveBeenCalledWith('site/not-found: no site site-1');
    expect(presenter.presentFeeds).not.toHaveBeenCalled();
  });
});
