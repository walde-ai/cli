import { describe, expect, it, vi } from 'vitest';
import { err, ok, type SiteUserAccount, type SiteUserLinkCode, WaldeSiteUserAccountError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IUserAccountsPresenter } from '@/cli/domain/ports/presenters/i-user-accounts-presenter';
import { CommandUserAccounts } from '../command-user-accounts';
import { CommandUserLink } from '../command-user-link';
import { CommandUserUnlink } from '../command-user-unlink';
import type { ResolvedUserPoolTarget, ResolveUserPoolTarget } from '../resolve-user-pool-target';

const CODE: SiteUserLinkCode = { channel: 'whatsapp', code: 'LINK-K7M4Q-2XH9P', url: 'https://wa.me/391234567890?text=LINK-K7M4Q-2XH9P', expiresAt: '2027-01-07T09:30:00.000Z' };
const WHATSAPP: SiteUserAccount = { id: '01KDR6M8Q4T0V6X2Y9ZABCDEFG', channel: 'whatsapp', linkedAt: '2026-12-31T09:41:12.000Z', lastMessageAt: '2027-01-02T17:05:40.000Z' };
const TELEGRAM: SiteUserAccount = { ...WHATSAPP, id: '01KDR6M8Q4T0V6X2Y9ZABCDEFH', channel: 'telegram' };
const ANNA = { email: 'anna@example.com', local: false };

/** The three commands against a site or a local pool that has `accounts`. */
function setUp({ accounts = [WHATSAPP, TELEGRAM], mode = 'deployed' as ResolvedUserPoolTarget['mode'], refusal = null as WaldeSiteUserAccountError | null } = {}) {
  const asked: unknown[] = [];
  const answer = <T>(call: unknown, value: T) => {
    asked.push(call);
    return { resolve: async () => (refusal === null ? ok(value) : err(refusal)) };
  };
  const user = (identity: unknown) => ({
    linkedAccounts: () => ({
      createCode: (params: unknown) => answer(['createCode', identity, params], CODE),
      list: () => answer(['list', identity], accounts),
      unlink: ({ id }: { id: string }) => answer(['unlink', identity, id], accounts.filter((account) => account.id !== id)),
    }),
  });
  const localUserPool = vi.fn(() => ({ user }));
  const userPool = vi.fn(() => ({ user }));
  const target = mode === 'local'
    ? { mode, workspaceRoot: '/work', poolName: 'members' }
    : { mode, siteId: 's-4f2a', poolName: 'members', walde: { site: () => ({ userPool }) } };
  const execute = vi.fn(async () => target);
  const presenter = {
    presentCode: vi.fn(), presentCodeJson: vi.fn(), presentAccounts: vi.fn(), presentAccountsJson: vi.fn(), presentUnlinked: vi.fn(), presentError: vi.fn(),
  } satisfies IUserAccountsPresenter;
  const parts = [{ execute } as unknown as ResolveUserPoolTarget, presenter, (() => ({ localUserPool })) as never] as const;
  return {
    asked, execute, localUserPool, presenter, userPool,
    link: new CommandUserLink(...parts), accounts: new CommandUserAccounts(...parts), unlink: new CommandUserUnlink(...parts),
  };
}

describe('walde user link, accounts and unlink', () => {
  it('makes a code for a user of a site', async () => {
    const { asked, link, presenter, userPool } = setUp();
    await link.execute({ ...ANNA, channel: 'whatsapp', json: false });
    expect(userPool).toHaveBeenCalledWith({ name: 'members' });
    expect(asked).toEqual([['createCode', { email: 'anna@example.com' }, { channel: 'whatsapp' }]]);
    expect(presenter.presentCode).toHaveBeenCalledWith({ user: 'anna@example.com', code: CODE, isLocal: false });
  });

  it('makes a code for a user of a local pool, whose page is on the port of walde dev', async () => {
    const { link, localUserPool, presenter } = setUp({ mode: 'local' });
    await link.execute({ id: 'sub-1', local: true, channel: 'whatsapp', port: 4001, json: false });
    expect(localUserPool).toHaveBeenCalledWith({ path: '/work', name: 'members', port: 4001 });
    expect(presenter.presentCode).toHaveBeenCalledWith({ user: 'sub-1', code: CODE, isLocal: true });
  });

  it('lists the accounts', async () => {
    const { accounts, asked, presenter } = setUp();
    await accounts.execute({ ...ANNA, json: false });
    expect(asked).toEqual([['list', { email: 'anna@example.com' }]]);
    expect(presenter.presentAccounts).toHaveBeenCalledWith({ user: 'anna@example.com', accounts: [WHATSAPP, TELEGRAM] });
  });

  it('ends a link, and says on which channel', async () => {
    const { asked, presenter, unlink } = setUp();
    await unlink.execute({ ...ANNA, account: TELEGRAM.id, json: false });
    expect(asked).toEqual([['list', { email: 'anna@example.com' }], ['unlink', { email: 'anna@example.com' }, TELEGRAM.id]]);
    expect(presenter.presentUnlinked).toHaveBeenCalledWith({ user: 'anna@example.com', channel: 'telegram' });
  });

  it('prints the answers of the API with --json', async () => {
    const { accounts, link, presenter, unlink } = setUp();
    await link.execute({ ...ANNA, channel: 'whatsapp', json: true });
    await accounts.execute({ ...ANNA, json: true });
    await unlink.execute({ ...ANNA, account: WHATSAPP.id, json: true });
    expect(presenter.presentCodeJson).toHaveBeenCalledWith(CODE);
    expect(presenter.presentAccountsJson.mock.calls).toEqual([[[WHATSAPP, TELEGRAM]], [[TELEGRAM]]]);
    expect([presenter.presentCode, presenter.presentAccounts, presenter.presentUnlinked].flatMap(({ mock }) => mock.calls)).toEqual([]);
  });

  it('refuses a wrong option before it looks for the site', async () => {
    const { execute, link, unlink } = setUp();
    await expect(link.execute({ ...ANNA, channel: 'sms', json: false })).rejects.toThrow('"sms" is not a channel. The channels are whatsapp and telegram.');
    await expect(link.execute({ local: false, channel: 'whatsapp', json: false })).rejects.toThrow(UserError);
    await expect(unlink.execute({ ...ANNA, id: 'sub-1', account: 'x', json: false })).rejects.toThrow(UserError);
    expect(execute).not.toHaveBeenCalled();
  });

  it('refuses an account that the user does not have, and ends none', async () => {
    const { asked, unlink } = setUp();
    await expect(unlink.execute({ ...ANNA, account: 'other', json: false })).rejects.toThrow('anna@example.com has no account "other". walde user accounts lists the accounts of a user.');
    expect(asked).toHaveLength(1);
  });

  it('passes the sentence of a refusal on', async () => {
    const refusal = new WaldeSiteUserAccountError('no-agent', 'No agent of this site answers the users of the pool "members". Name the pool in chat.userPools of a profile, and push it.');
    const { link } = setUp({ refusal });
    await expect(link.execute({ ...ANNA, channel: 'whatsapp', json: false })).rejects.toBe(refusal);
  });
});
