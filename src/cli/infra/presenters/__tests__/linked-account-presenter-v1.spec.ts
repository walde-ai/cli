import { afterEach, describe, expect, it } from 'vitest';
import type { LinkedAccount, LinkedAccountRouting } from '@walde.ai/sdk';

import { LinkedAccountPresenterV1, linkedAccountLines } from '@/cli/infra/presenters/linked-account-presenter-v1';

/** The surfaces of `walde linked-account`, line by line. */

const ORDERS: Extract<LinkedAccountRouting, { kind: 'agent' }> = {
  kind: 'agent', projectId: 'p-shop', projectName: 'Shop', profile: 'orders-chat', agentName: 'Orders', policy: 'exclusive', state: 'available',
};
const counter = (routing: LinkedAccountRouting = ORDERS): LinkedAccount => ({ channel: 'whatsapp', accountId: 'IT.1', label: '393331234567', email: 'counter@shop.example', routing });
const NORA: LinkedAccount = { channel: 'telegram', accountId: '7120045511', label: '', email: 'nora@shop.example', routing: { kind: 'walde' } };

function setUp() {
  const written: string[] = [];
  const errors: string[] = [];
  const plain = (into: string[]) => (text: string): void => { into.push(text.replace(/\u001b\[[0-9;]*m/g, '')); };
  return { presenter: new LinkedAccountPresenterV1({ write: plain(written), writeError: plain(errors) }), written, errors };
}

afterEach(() => { process.exitCode = undefined; });

describe('walde linked-account list', () => {
  it('names each account, its person and who gets its messages', () => {
    const { presenter, written } = setUp();
    presenter.presentAccounts([counter(), NORA]);

    expect(written.join('')).toBe([
      'Account       Channel   Person                Default agent  Other agents',
      '393331234567  WhatsApp  counter@shop.example  Orders · Shop  not reachable',
      '7120045511    Telegram  nora@shop.example     Walde          -',
      '',
    ].join('\n'));
  });

  it.each<[Partial<typeof ORDERS>, string]>([
    [{ policy: 'open' }, 'Orders · Shop  reachable'],
    [{ state: 'unavailable' }, 'Orders · Shop (not available)  not reachable'],
    [{ state: 'unavailable', agentName: '' }, 'orders-chat · Shop (not available)  not reachable'],
    [{ state: 'unavailable', agentName: '', projectName: '' }, 'orders-chat (not available)  not reachable'],
    [{ state: 'unknown', agentName: '', projectName: '' }, 'orders-chat (could not be checked)  not reachable'],
    [{ state: 'hidden', projectId: '', profile: '', agentName: '', projectName: '' }, 'Hidden agent (no access to its project)  not reachable'],
  ])('says of the default agent %o what it knows', (changes, words) => {
    expect(linkedAccountLines([counter({ ...ORDERS, ...changes })])[1]).toBe(`393331234567  WhatsApp  counter@shop.example  ${words}`);
  });

  it('says that no account is linked', () => {
    const { presenter, written } = setUp();
    presenter.presentAccounts([]);

    expect(written).toEqual(['No account on WhatsApp or Telegram is linked to a person of this business.\n']);
  });
});

describe('walde linked-account set-agent and remove-agent', () => {
  it('say who gets the messages now', () => {
    const { presenter, written } = setUp();
    presenter.presentChanged(counter());
    presenter.presentChanged(NORA);

    expect(written).toEqual(['Orders gets the messages of 393331234567. Walde cannot be reached from this account.\n', 'Walde gets the messages of 7120045511.\n']);
  });

  it('print JSON as the API answers it', () => {
    const { presenter, written } = setUp();
    presenter.presentAccountsJson([counter(), NORA]);
    presenter.presentChangedJson(NORA);

    expect(written.map((line) => JSON.parse(line))).toEqual([{ linkedAccounts: [counter(), NORA] }, { linkedAccount: NORA }]);
  });

  it('print a refusal on stderr and exit 1', () => {
    const { errors, presenter, written } = setUp();
    presenter.presentError(new Error('This business has no linked account.'));

    expect({ errors, written, exitCode: process.exitCode }).toEqual({ errors: ['Error: This business has no linked account.\n'], written: [], exitCode: 1 });
  });
});
