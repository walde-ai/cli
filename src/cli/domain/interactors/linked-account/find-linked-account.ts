import type { LinkedAccount } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

export const CHANNEL_NAMES: Readonly<Record<LinkedAccount['channel'], string>> = { whatsapp: 'WhatsApp', telegram: 'Telegram' };

/** What a person calls an account: its phone number, or its id where the channel shows none. */
export function nameOfAccount({ accountId, label }: Pick<LinkedAccount, 'accountId' | 'label'>): string {
  return label === '' ? accountId : label;
}

/**
 * The account that a person means.
 *
 * @param wanted.account its id, or its phone number in any spelling with the country code
 * @param wanted.channel needed only when two channels have the same number
 * @throws UserError for none, and for several
 */
export function findLinkedAccount(accounts: readonly LinkedAccount[], { account, channel }: { readonly account: string; readonly channel?: string }): LinkedAccount {
  if (channel !== undefined && !isLinkedChannel(channel)) {
    throw new UserError(`"${channel}" is not a channel. The channels are ${Object.keys(CHANNEL_NAMES).join(' and ')}.`);
  }
  if (accounts.length === 0) {
    throw new UserError('This business has no linked account.');
  }
  const number = account.replace(/\D/g, '').replace(/^00/, '');
  const inChannel = accounts.filter((candidate) => channel === undefined || candidate.channel === channel);
  if (channel !== undefined && inChannel.length === 0) {
    throw new UserError(`This business has no linked account on ${CHANNEL_NAMES[channel]}.`);
  }
  const found = inChannel.filter(({ accountId, label }) => accountId === account || (label !== '' && label === number));
  if (found.length === 0) {
    throw new UserError(`This business has no linked account ${account}. These are linked: ${inChannel.map(nameOfAccount).join(', ')}`);
  }
  if (found.length > 1) {
    const names = found.map((candidate) => `${candidate.accountId} on ${CHANNEL_NAMES[candidate.channel]} (${candidate.email})`).join(', ');
    throw new UserError(`${account} names ${found.length} linked accounts: ${names}. Pass --channel, or the id of the account.`);
  }
  return found[0]!;
}

function isLinkedChannel(channel: string): channel is LinkedAccount['channel'] {
  return Object.hasOwn(CHANNEL_NAMES, channel);
}
