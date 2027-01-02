import { afterEach, describe, expect, it } from 'vitest';
import type { SiteUserAccount, SiteUserLinkCode } from '@walde.ai/sdk';

import { UserAccountsPresenterV1 } from '@/cli/infra/presenters/user-accounts-presenter-v1';

/** The surfaces of `walde user link`, `accounts` and `unlink`, line by line. */

const CODE: SiteUserLinkCode = { channel: 'whatsapp', code: 'LINK-K7M4Q-2XH9P', url: 'https://wa.me/391234567890?text=LINK-K7M4Q-2XH9P', expiresAt: '2027-01-07T09:30:00.000Z' };
const ACCOUNT: SiteUserAccount = { id: '01KDR6M8Q4T0V6X2Y9ZABCDEFG', channel: 'whatsapp', linkedAt: '2026-12-31T09:41:12.000Z', lastMessageAt: '2027-01-02T17:05:40.000Z' };
const user = 'anna@example.com';

function printed(show: (presenter: UserAccountsPresenterV1) => void): string {
  const written: string[] = [];
  show(new UserAccountsPresenterV1({ write: (text) => { written.push(text); }, writeError: (text) => { written.push(`stderr: ${text.replace(/\u001b\[[0-9;]*m/g, '')}`); }, timeZone: 'Europe/Rome' }));
  return written.join('');
}

describe('UserAccountsPresenterV1', () => {
  afterEach(() => { process.exitCode = undefined; });

  it('gives the link to send, and the code for whoever types it', () => {
    expect(printed((presenter) => presenter.presentCode({ user, code: CODE, isLocal: false }))).toBe([
      'Send this link to anna@example.com. It works once, until 7 January 2027, 10:30.',
      '',
      '  https://wa.me/391234567890?text=LINK-K7M4Q-2XH9P',
      '',
      'Or let them send the code LINK-K7M4Q-2XH9P to Walde on WhatsApp.',
      '',
    ].join('\n'));
  });

  it('says of a local code that a page stands for the phone', () => {
    const url = 'http://localhost:3001/_walde/link/LINK-K7M4Q-2XH9P';
    expect(printed((presenter) => presenter.presentCode({ user, code: { ...CODE, url }, isLocal: true }))).toBe([
      'Open this page while walde dev runs. It stands for the phone of anna@example.com, and works once, until 7 January 2027, 10:30.',
      '',
      `  ${url}`,
      '',
    ].join('\n'));
  });

  it('lists the accounts, or says that there is none', () => {
    expect(printed((presenter) => presenter.presentAccounts({ user, accounts: [ACCOUNT] }))).toBe([
      'ID                          CHANNEL   LINKED              LAST MESSAGE',
      '01KDR6M8Q4T0V6X2Y9ZABCDEFG  whatsapp  31 Dec 2026, 10:41  2 Jan 2027, 18:05',
      '',
    ].join('\n'));
    expect(printed((presenter) => presenter.presentAccounts({ user, accounts: [] }))).toBe('anna@example.com has no account on WhatsApp or Telegram.\n');
  });

  it('says which account a user lost', () => {
    expect(printed((presenter) => presenter.presentUnlinked({ user, channel: 'whatsapp' }))).toBe('anna@example.com is no longer linked to this WhatsApp account.\n');
  });

  it('writes a refusal to stderr, and exits 1', () => {
    const message = 'No agent of this site answers the users of the pool "members". Name the pool in chat.userPools of a profile, and push it.';
    expect(printed((presenter) => presenter.presentError(new Error(message)))).toBe(`stderr: Error: ${message}\n`);
    expect(process.exitCode).toBe(1);
  });

  it('prints one JSON document on one line', () => {
    expect(printed((presenter) => presenter.presentCodeJson(CODE))).toBe(`${JSON.stringify({ code: CODE })}\n`);
    expect(printed((presenter) => presenter.presentAccountsJson([ACCOUNT]))).toBe(`${JSON.stringify({ accounts: [ACCOUNT] })}\n`);
  });
});
