import type { AccessLine, ACCOUNT_PERMISSIONS, Member, MemberAccess, PROJECT_PERMISSIONS } from '@walde.ai/sdk';

import type { PermissionConsequence } from '@/cli/domain/entities/permission-list';

/** The name of a project, or its id when the person cannot see it. */
export type ProjectNameOf = (projectId: string) => string;

/** Somebody and what they may do. `state` is `null` for the person who asks about themselves. */
export interface ShownPerson extends Pick<Member, 'email' | 'firstName' | 'lastName' | 'owner'> {
  readonly state: Member['state'] | null;
  readonly access: MemberAccess;
}

/** What somebody may do on one project. */
export interface ShownProjectAccess {
  readonly projectId: string;
  readonly line: AccessLine;
  /** The project has no line of its own, so the one for every project counts. */
  readonly isGeneral: boolean;
}

/** Where a change was made. */
export type AccessPlace = { readonly kind: 'project'; readonly projectId: string } | { readonly kind: 'everyProject' } | { readonly kind: 'account' };

export interface AccessChange {
  readonly email: string;
  readonly place: AccessPlace;
  /** What the member has there now. */
  readonly now: { readonly role: string | null; readonly permissions: readonly string[] };
  readonly given: readonly PermissionConsequence[];
  readonly taken: readonly PermissionConsequence[];
}

/** The permissions that `walde member permissions` lists. */
export interface PermissionCatalog {
  readonly project: readonly (typeof PROJECT_PERMISSIONS)[number][];
  readonly account: readonly (typeof ACCOUNT_PERMISSIONS)[number][];
}

/** Output and the prompt of `walde member`. */
export interface IMemberPresenter {
  /** What a command answers with `--json`. */
  presentJson(value: unknown): void;
  presentMembers(members: readonly Member[], nameOf: ProjectNameOf): void;
  presentPerson(person: ShownPerson, nameOf: ProjectNameOf): void;
  presentProjectAccess(person: ShownPerson, access: ShownProjectAccess, nameOf: ProjectNameOf): void;
  presentPermissions(catalog: PermissionCatalog): void;
  /** `account` holds the permissions on the account that the person was invited with. */
  presentInvited(change: AccessChange & { readonly account: readonly string[] }, nameOf: ProjectNameOf): void;
  /** The person had an invitation already. */
  presentInvitedAgain(email: string): void;
  presentChange(change: AccessChange, nameOf: ProjectNameOf): void;
  /** After a change, as long as the platform saves permissions that it does not apply. */
  presentNotApplied(): void;
  confirmRemoval(email: string): Promise<boolean>;
  /** After a no to the prompt. */
  presentRemovalDeclined(): void;
  presentRemoved(email: string): void;
  /** `Error: <message>`; exits 1. */
  presentError(error: Error): void;
}
