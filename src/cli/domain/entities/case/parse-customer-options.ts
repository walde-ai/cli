import type { CustomerDeletionParams } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

import { parsePoolUser } from './parse-pool-user';

export interface CustomerOptions {
  /** The first argument: the identifier under which an external person started the cases. */
  readonly identifier?: string;
  /** A user of a pool, as `<pool>:<user id>`. */
  readonly user?: string;
}

/** The one customer whom a command names. */
export function parseCustomer({ identifier, user }: CustomerOptions): CustomerDeletionParams['requester'] {
  if (identifier !== undefined && user !== undefined) {
    throw new UserError('Give an identifier or --user, not both.');
  }
  if (identifier !== undefined && identifier !== '') {
    return { external: identifier };
  }
  const named = user === undefined ? null : parsePoolUser(user);
  if (named === null) {
    throw new UserError(user === undefined ? 'Give an identifier or --user <pool>:<user id>.' : '--user must be <pool>:<user id>.');
  }
  return named;
}
