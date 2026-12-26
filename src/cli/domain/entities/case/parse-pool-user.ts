import type { CaseUser } from '@walde.ai/sdk';

const USER_ID = /^[A-Za-z0-9_-]{1,128}$/;
const POOL = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

/** The user that `<pool>:<user id>` names, or null for another text. */
export function parsePoolUser(value: string): Extract<CaseUser, { readonly scope: 'pool' }> | null {
  const [pool, userId, ...others] = value.split(':');
  return userId !== undefined && others.length === 0 && POOL.test(pool) && isUserId(userId) ? { scope: 'pool', pool, userId } : null;
}

export function isUserId(value: string): boolean {
  return USER_ID.test(value);
}
