import { ACCOUNT_PERMISSIONS, PROJECT_PERMISSIONS, PROJECT_ROLES } from '@walde.ai/sdk';
import type { MemberAccess, ProjectRole, WaldeAdmin } from '@walde.ai/sdk';

import { resourceOf, resourcesOf } from '@/cli/domain/entities/permission-list';
import { UserError } from '@/cli/domain/exceptions';
import type { IMemberPresenter, PermissionCatalog, ShownPerson, ShownProjectAccess } from '@/cli/domain/ports/presenters/i-member-presenter';

import { type MemberCommandDependencies, openMemberAdmin, readProjectNames, resolved } from './member-command-context';

/** What `walde member` shows: the people of the account, what one of them may do, and the list of all permissions. */
export class CommandMemberRead {
  constructor(private readonly deps: MemberCommandDependencies, private readonly presenter: IMemberPresenter) {}

  async list({ json }: { readonly json: boolean }): Promise<void> {
    const walde = await openMemberAdmin(this.deps);
    const members = await resolved(walde.members().list());
    if (json) return this.presenter.presentJson({ members });
    this.presenter.presentMembers(members, await readProjectNames(walde));
  }

  /** Without an email, the access of the person who asks. */
  async show({ email, project, json }: { readonly email?: string; readonly project?: string; readonly json: boolean }): Promise<void> {
    const walde = await openMemberAdmin(this.deps);
    const person = email === undefined ? await themselves(walde) : await resolved(walde.member({ email }));
    if (project !== undefined) {
      const access = accessOn(person.access, project);
      if (json) return this.presenter.presentJson({ projectId: project, ...access.line });
      return this.presenter.presentProjectAccess(person, access, await readProjectNames(walde));
    }
    if (json) return this.presenter.presentJson(person);
    this.presenter.presentPerson(person, await readProjectNames(walde));
  }

  /** Asks the platform nothing: the names are those that this version of the CLI knows. */
  permissions({ resource, role, json }: { readonly resource?: string; readonly role?: string; readonly json: boolean }): void {
    const catalog = catalogOf({ resources: resource?.split(',').map((name) => name.trim()), role });
    if (json) return this.presenter.presentJson(catalog);
    this.presenter.presentPermissions(catalog);
  }
}

async function themselves(walde: WaldeAdmin): Promise<ShownPerson> {
  const [me, { owner, access }] = await Promise.all([resolved(walde.me()), resolved(walde.me().access())]);
  return { ...me, state: null, owner, access };
}

function accessOn({ everyProject, projects }: MemberAccess, projectId: string): ShownProjectAccess {
  const own = projects[projectId];
  return { projectId, line: own ?? everyProject, isGeneral: own === undefined };
}

function catalogOf({ resources, role }: { readonly resources?: readonly string[]; readonly role?: string }): PermissionCatalog {
  const everything = resourcesOf([...PROJECT_PERMISSIONS, ...ACCOUNT_PERMISSIONS]);
  const unknown = resources?.find((name) => !everything.includes(name));
  if (unknown !== undefined) throw new UserError(`Unknown resource "${unknown}". The resources are ${everything.join(', ')}.`);
  if (role !== undefined && !(PROJECT_ROLES as readonly string[]).includes(role)) throw new UserError(`Unknown role "${role}". The roles are ${PROJECT_ROLES.join(', ')}.`);
  const isAsked = ({ name }: { readonly name: string }): boolean => resources === undefined || resources.includes(resourceOf(name));
  return {
    project: PROJECT_PERMISSIONS.filter((permission) => isAsked(permission) && (role === undefined || (permission.roles as readonly ProjectRole[]).includes(role as ProjectRole))),
    // No role holds a permission on the account.
    account: role === undefined ? ACCOUNT_PERMISSIONS.filter(isAsked) : [],
  };
}
