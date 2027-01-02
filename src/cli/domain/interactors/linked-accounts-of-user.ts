import type { MakeWaldeWorkspace, SiteUserAccountsFuture, UserPoolIdentity } from '@walde.ai/sdk';

import type { ResolvedUserPoolTarget } from '@/cli/domain/interactors/resolve-user-pool-target';

export interface LinkedAccountsOfUserParams {
  readonly target: ResolvedUserPoolTarget;
  readonly identity: UserPoolIdentity;
  /** The port `walde dev` serves on, which only the address of a local code has. */
  readonly port?: number;
}

/** The accounts on WhatsApp and Telegram of a user, in the pool of a site or in a local one. */
export function linkedAccountsOfUser({ identity, port, target }: LinkedAccountsOfUserParams, makeWorkspace: typeof MakeWaldeWorkspace): SiteUserAccountsFuture {
  return target.mode === 'local'
    ? makeWorkspace().localUserPool({ path: target.workspaceRoot, name: target.poolName, port }).user(identity).linkedAccounts()
    : target.walde.site({ id: target.siteId }).userPool({ name: target.poolName }).user(identity).linkedAccounts();
}
