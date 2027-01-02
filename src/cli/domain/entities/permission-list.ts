import { ACCOUNT_PERMISSIONS, PROJECT_PERMISSIONS } from '@walde.ai/sdk';
import type { AccountPermission, ProjectPermission } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

const WILDCARD = ':*';
const NEEDS: ReadonlyMap<string, readonly string[]> = new Map([...PROJECT_PERMISSIONS, ...ACCOUNT_PERMISSIONS].map(({ name, needs }) => [name, needs]));

/** The permissions of a comma-separated list on a project, where `post:*` stands for every permission of a resource. */
export function projectPermissionsOf(list: string): readonly ProjectPermission[] {
  return expanded(list, PROJECT_PERMISSIONS, 'a project');
}

/** The same for the permissions on the account. */
export function accountPermissionsOf(list: string): readonly AccountPermission[] {
  return expanded(list, ACCOUNT_PERMISSIONS, 'the account');
}

/** The resources of the given permissions, in their order. */
export function resourcesOf(permissions: readonly { readonly name: string }[]): readonly string[] {
  return [...new Set(permissions.map(({ name }) => resourceOf(name)))];
}

export function resourceOf(permission: string): string {
  return permission.slice(0, permission.indexOf(':'));
}

/** A name that this version does not know goes to the platform, which can be newer and refuses what does not exist. */
function expanded<P extends ProjectPermission | AccountPermission>(list: string, known: readonly { readonly name: P }[], holder: string): readonly P[] {
  const names = list.split(',').map((name) => name.trim()).filter((name) => name !== '');
  return [...new Set(names.flatMap((name) => {
    if (!name.endsWith(WILDCARD)) return [name as P];
    const resource = name.slice(0, -WILDCARD.length);
    const ofResource = known.flatMap((permission) => (resourceOf(permission.name) === resource ? [permission.name] : []));
    if (ofResource.length === 0) throw new UserError(`Unknown resource "${resource}". The resources of ${holder} are ${resourcesOf(known).join(', ')}.`);
    return ofResource;
  }))];
}

/** Permissions that a change gave or took beside those that were named, with the named ones that are the reason. */
export interface PermissionConsequence {
  readonly because: readonly string[];
  readonly permissions: readonly string[];
}

/** What came with the `named` permissions, because they need it. */
export function alsoGiven({ named, before, after }: { readonly named: readonly string[]; readonly before: readonly string[]; readonly after: readonly string[] }): readonly PermissionConsequence[] {
  return groupedByReason(added({ from: before, to: after, but: named }), (given) => named.filter((name) => needsOf(name).has(given)));
}

/** What went with the `named` permissions, because it needs them. */
export function alsoTaken({ named, before, after }: { readonly named: readonly string[]; readonly before: readonly string[]; readonly after: readonly string[] }): readonly PermissionConsequence[] {
  return groupedByReason(added({ from: after, to: before, but: named }), (taken) => named.filter((name) => needsOf(taken).has(name)));
}

function added({ from, to, but }: { readonly from: readonly string[]; readonly to: readonly string[]; readonly but: readonly string[] }): readonly string[] {
  return to.filter((name) => !from.includes(name) && !but.includes(name));
}

/** Everything that a permission needs, also through another one. */
function needsOf(permission: string): ReadonlySet<string> {
  const direct = NEEDS.get(permission) ?? [];
  return new Set(direct.flatMap((needed) => [needed, ...needsOf(needed)]));
}

function groupedByReason(permissions: readonly string[], reasonsOf: (permission: string) => readonly string[]): readonly PermissionConsequence[] {
  const groups = new Map<string, { because: readonly string[]; permissions: string[] }>();
  for (const permission of permissions) {
    const because = reasonsOf(permission);
    const group = groups.get(because.join()) ?? { because, permissions: [] };
    group.permissions.push(permission);
    groups.set(because.join(), group);
  }
  return [...groups.values()];
}
