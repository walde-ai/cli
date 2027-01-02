import type { SiteUserAccount, SiteUserAccountChannel, SiteUserLinkCode } from '@walde.ai/sdk';

/** What `walde user link`, `accounts` and `unlink` print. `user` is the address or the id that the person typed. */
export interface IUserAccountsPresenter {
  /** @param params.isLocal whether the address of the code is a page of `walde dev` */
  presentCode(params: { readonly user: string; readonly code: SiteUserLinkCode; readonly isLocal: boolean }): void;
  presentCodeJson(code: SiteUserLinkCode): void;
  presentAccounts(params: { readonly user: string; readonly accounts: readonly SiteUserAccount[] }): void;
  presentAccountsJson(accounts: readonly SiteUserAccount[]): void;
  presentUnlinked(params: { readonly user: string; readonly channel: SiteUserAccountChannel }): void;
  presentError(error: Error): void;
}
