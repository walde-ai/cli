import type { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, SiteCasesFuture, SiteCloudVersionsFuture, type S3ClientFactory, type WaldeAdmin, type WaldeAdminConfigData } from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import type { ICloudVersionPresenter } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';

import { createCloudVersionCommandGroup } from '../version/index';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({ ...(await importOriginal<typeof import('@walde.ai/sdk')>()), MakeWaldeAdmin: vi.fn() }));

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.gamma.walde.ai', wsEndpoint: 'wss://ws', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory,
};
const ORDERS = { kind: 'task', name: 'create-order', version: 7 } as const;
const NOTHING_MORE = { items: [], nextCursor: '' };

let requests: unknown[][];
let printed: unknown[][];

function adminClient(): WaldeAdmin {
  const record = (answer: unknown) => async (...asked: unknown[]) => { requests.push(asked); return answer as never; };
  const versions = { list: record(NOTHING_MORE), block: record({ ...ORDERS, state: 'kept' }), unblock: record({ ...ORDERS, state: 'kept' }) };
  const site = ({ id }: { readonly id: string }): unknown => ({
    cases: () => new SiteCasesFuture({ onSite: record(NOTHING_MORE), onCase: record(null) }, id),
    cloud: () => ({ versions: () => new SiteCloudVersionsFuture(versions, id) }),
  });
  return { site } as unknown as WaldeAdmin;
}

function group(): Command {
  const presenter = new Proxy({}, { get: (_, method) => (...received: unknown[]) => { printed.push([method, ...received]); } }) as ICloudVersionPresenter;
  return createCloudVersionCommandGroup({ credentialsProvider: {} as never, configLoader: { execute: async () => new Config(SETTINGS) } as never, projectRepository: {} as never, presenter });
}

const version = async (...args: string[]): Promise<void> => { await group().parseAsync([...args, '--site-id', 'site-1'], { from: 'user' }); };

beforeEach(() => {
  [requests, printed] = [[], []];
  vi.mocked(MakeWaldeAdmin).mockReturnValue(adminClient());
});
afterEach(() => { vi.mocked(MakeWaldeAdmin).mockReset(); vi.restoreAllMocks(); });

describe('walde cloud version', () => {
  it('registers its commands, each with the options of the site and the stage', () => {
    const { commands } = group();
    expect(commands.map((command) => command.name())).toEqual(['list', 'block', 'unblock', 'runs', 'release']);
    commands.forEach(({ options }) => expect(options.map(({ long }) => long)).toEqual(expect.arrayContaining(['--site-id', '--target', '--stage'])));
  });

  it.each<[string[], unknown[]]>([
    [['list', 'create-order', '--blocked'], ['site-1', { name: 'create-order', blocked: true, cursor: '' }]],
    [['block', 'create-order@7', '--reason', 'Wrong'], ['site-1', { ...ORDERS, reason: 'Wrong' }]],
    [['unblock', 'create-order@7'], ['site-1', ORDERS]],
    [['runs', 'create-order@7'], ['site-1', 'blocked', { ...ORDERS, cursor: '' }]],
    [['release', 'create-order@7', '--move', '--confirm'], ['site-1', 'release-blocked', { ...ORDERS, mode: 'move', cursor: '' }]],
    [['release', 'create-order@7', '--resume'], ['site-1', 'release-blocked', { ...ORDERS, mode: 'resume', cursor: '' }]],
  ])('%j asks the platform', async (args, request) => {
    await version(...args);
    expect(requests).toEqual([request]);
  });

  it('puts the stage into the command that it prints', async () => {
    await version('unblock', 'create-order@7', '--stage', 'beta');
    expect(printed).toEqual([['presentUnblocked', expect.objectContaining({ resumeCommand: 'walde cloud version release create-order@7 --resume --site-id site-1 --stage beta' })]]);
  });
});
