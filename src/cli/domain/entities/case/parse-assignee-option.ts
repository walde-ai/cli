import type { CaseUser } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

import { isUserId, parsePoolUser } from './parse-pool-user';

/** `me`, the id of a Walde user, or `<pool>:<user id>`. */
export function parseAssigneeOption(value: string): CaseUser | 'me' {
  if (value === 'me') {
    return value;
  }
  if (isUserId(value)) {
    return { scope: 'walde', userId: value };
  }
  const user = parsePoolUser(value);
  if (user === null) {
    throw new UserError('--assignee must be me, a user id, or <pool>:<user id>.');
  }
  return user;
}
