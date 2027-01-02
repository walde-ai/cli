import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, MakeWaldeAdmin, ok, WaldeLinkedAccountError } from '@walde.ai/sdk';
import type { CredentialsProvider, LinkedAccount, S3ClientFactory, WaldeAdmin } from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { CommandLinkedAccount } from '@/cli/domain/interactors/linked-account/command-linked-account';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { ILinkedAccountPresenter } from '@/cli/domain/ports/presenters/i-linked-account-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({ ...(await importOriginal<typeof import('@walde.ai/sdk')>()), MakeWaldeAdmin: vi.fn() }));

/** `walde linked-account` over a fake admin client. */

const COUNTER: LinkedAccount = { channel: 'whatsapp', accountId: 'IT.1', label: '393331234567', email: 'counter@shop.example', routing: { kind: 'walde' } };
const NORA: LinkedAccount = { channel: 'telegram', accountId: '7120045511', label: '', email: 'nora@shop.example', routing: { kind: 'walde' } };
const TO_ORDERS: LinkedAccount = {
  ...COUNTER, routing: { kind: 'agent', projectId: 'p-shop', projectName: 'Shop', profile: 'orders-chat', agentName: 'Orders', policy: 'exclusive', state: 'available' },
};

function setUp({ accounts = [COUNTER, NORA], refusal, workspace = { projectId: 'p-shop' } }: {
  readonly accounts?: readonly LinkedAccount[];
  readonly refusal?: WaldeLinkedAccountError;
  readonly workspace?: { readonly projectId: string } | null;
} = {}) {
  const requests: { readonly op: string; readonly account: string; readonly agent?: object }[] = [];
  const answering = (request: (typeof requests)[number], account: LinkedAccount) => ({
    resolve: async () => {
      requests.push(request);
      return refusal === undefined ? ok(account) : err(refusal);
    },
  });
  vi.mocked(MakeWaldeAdmin).mockReturnValue({
    linkedAccounts: () => ({ list: () => ({ resolve: async () => ok(accounts) }) }),
    linkedAccount: ({ accountId, channel }: LinkedAccount) => ({
      setDefaultAgent: (agent: object) => answering({ op: 'set', account: `${channel} ${accountId}`, agent }, TO_ORDERS),
      removeDefaultAgent: () => answering({ op: 'remove', account: `${channel} ${accountId}` }, COUNTER),
    }),
  } as unknown as WaldeAdmin);
  const presenter = { presentAccounts: vi.fn(), presentAccountsJson: vi.fn(), presentChanged: vi.fn(), presentChangedJson: vi.fn(), presentError: vi.fn() } satisfies ILinkedAccountPresenter;
  const settings = { endpoint: 'https://api.gamma.walde.ai', wsEndpoint: 'wss://ws', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory };
  const command = new CommandLinkedAccount({
    credentialsProvider: {} as CredentialsProvider,
    configLoader: { execute: async () => new Config(settings) } as unknown as ILoadConfig,
    workspaceLookup: { findWorkspace: async () => workspace },
  }, presenter);
  return { command, presenter, requests };
}

const AGENT = { profile: 'orders-chat', policy: 'exclusive', json: false };

beforeEach(() => { vi.mocked(MakeWaldeAdmin).mockReset(); });

describe('walde linked-account list', () => {
  it('prints the accounts, or the answer of the API', async () => {
    const { command, presenter } = setUp();
    await command.list({ json: false });
    await command.list({ json: true });

    expect(presenter.presentAccounts).toHaveBeenCalledWith([COUNTER, NORA]);
    expect(presenter.presentAccountsJson).toHaveBeenCalledWith([COUNTER, NORA]);
  });
});

describe('walde linked-account set-agent', () => {
  it.each(['393331234567', '+39 333 123 4567', '0039 333/1234567', 'IT.1'])('finds the account %s and sets an agent of the project of the folder', async (account) => {
    const { command, presenter, requests } = setUp();
    await command.setAgent({ ...AGENT, account });

    expect(requests).toEqual([{ op: 'set', account: 'whatsapp IT.1', agent: { projectId: 'p-shop', profile: 'orders-chat', policy: 'exclusive' } }]);
    expect(presenter.presentChanged).toHaveBeenCalledWith(TO_ORDERS);
  });

  it('takes the project of the option before that of the folder, and prints JSON when asked', async () => {
    const { command, presenter, requests } = setUp({ workspace: null });
    await command.setAgent({ ...AGENT, account: '7120045511', project: 'p-other', policy: 'open', json: true });

    expect(requests).toEqual([{ op: 'set', account: 'telegram 7120045511', agent: { projectId: 'p-other', profile: 'orders-chat', policy: 'open' } }]);
    expect(presenter.presentChangedJson).toHaveBeenCalledWith(TO_ORDERS);
    expect(presenter.presentChanged).not.toHaveBeenCalled();
  });

  it.each<[string, Parameters<typeof setUp>[0], Partial<Parameters<CommandLinkedAccount['setAgent']>[0]>, string]>([
    ['an account that is not linked', {}, { account: '393330000000' }, 'This business has no linked account 393330000000. These are linked: 393331234567, 7120045511'],
    ['an account of the other channel', {}, { account: '393331234567', channel: 'telegram' }, 'This business has no linked account 393331234567. These are linked: 7120045511'],
    ['a channel without linked accounts', { accounts: [COUNTER] }, { account: '7120045511', channel: 'telegram' }, 'This business has no linked account on Telegram.'],
    ['a business without linked accounts', { accounts: [] }, { account: '393331234567' }, 'This business has no linked account.'],
    ['a channel that nobody has', {}, { account: '7120045511', channel: 'fax' }, '"fax" is not a channel. The channels are whatsapp and telegram.'],
    ['a policy that is none', {}, { account: '7120045511', policy: 'closed' }, 'The policy is "open" or "exclusive".'],
    ['no project', { workspace: null }, { account: '7120045511' }, 'No project resolved. Run from a workspace directory or pass --project <projectId>.'],
  ])('stops at %s and asks for no change', async (_, given, options, sentence) => {
    const { command, requests } = setUp(given);

    await expect(command.setAgent({ ...AGENT, account: '', ...options })).rejects.toThrow(sentence);
    expect(requests).toEqual([]);
  });

  it('names every account with the same number, and takes the one of --channel', async () => {
    const twin: LinkedAccount = { ...NORA, accountId: '393331234567' };
    const { command, requests } = setUp({ accounts: [COUNTER, twin] });

    await expect(command.setAgent({ ...AGENT, account: '393331234567' })).rejects.toThrow(
      '393331234567 names 2 linked accounts: IT.1 on WhatsApp (counter@shop.example), 393331234567 on Telegram (nora@shop.example). Pass --channel, or the id of the account.',
    );
    await command.setAgent({ ...AGENT, account: '393331234567', channel: 'telegram' });
    expect(requests.map(({ account }) => account)).toEqual(['telegram 393331234567']);
  });

  it('hands on the sentence of a refusal', async () => {
    const refusal = new WaldeLinkedAccountError('agent-not-reachable', 'The profile orders cannot be reached from a phone.');
    const { command } = setUp({ refusal });

    await expect(command.setAgent({ ...AGENT, account: 'IT.1' })).rejects.toBe(refusal);
  });
});

describe('walde linked-account remove-agent', () => {
  it('gives the account back, and prints JSON when asked', async () => {
    const { command, presenter, requests } = setUp();
    await command.removeAgent({ account: '393331234567', json: false });
    await command.removeAgent({ account: '7120045511', channel: 'telegram', json: true });

    expect(requests).toEqual([{ op: 'remove', account: 'whatsapp IT.1' }, { op: 'remove', account: 'telegram 7120045511' }]);
    expect(presenter.presentChanged).toHaveBeenCalledWith(COUNTER);
    expect(presenter.presentChangedJson).toHaveBeenCalledWith(COUNTER);
  });
});
