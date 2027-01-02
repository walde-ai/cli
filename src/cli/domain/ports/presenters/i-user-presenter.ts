import type { SiteUserSummary } from '@walde.ai/sdk';

/**
 * Presenter port for the `walde user` command group.
 */
export interface IUserPresenter {
  presentInvitedUser(params: {
    readonly email: string;
    readonly pool: string;
    readonly groups: readonly string[];
    readonly local: boolean;
    readonly localLines: readonly string[];
  }): void;
  presentUserList(params: {
    readonly pool: string;
    readonly users: readonly SiteUserSummary[];
  }): void;
  presentGroupAdded(params: {
    readonly user: string;
    readonly group: string;
    readonly pool: string;
  }): void;
  presentGroupRemoved(params: {
    readonly user: string;
    readonly group: string;
    readonly pool: string;
  }): void;
  presentUserUpdated(params: { readonly user: string; readonly pool: string }): void;
  presentUserDisabled(params: { readonly user: string; readonly pool: string }): void;
  presentUserEnabled(params: { readonly user: string; readonly pool: string }): void;
  presentPasswordReset(params: {
    readonly user: string;
    readonly pool: string;
    readonly local: boolean;
    readonly localLines: readonly string[];
  }): void;
  confirmDelete(params: { readonly user: string; readonly pool: string }): Promise<boolean>;
  presentDeleteCancelled(): void;
  presentUserDeleted(params: { readonly user: string; readonly pool: string }): void;
}
