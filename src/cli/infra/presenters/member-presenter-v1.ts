import { ACCOUNT_PERMISSIONS, PROJECT_ROLES } from '@walde.ai/sdk';
import type { AccessLine, Member, ProjectRole } from '@walde.ai/sdk';

import { type PermissionConsequence, resourceOf, resourcesOf } from '@/cli/domain/entities/permission-list';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { AccessChange, AccessPlace, IMemberPresenter, PermissionCatalog, ProjectNameOf, ShownPerson, ShownProjectAccess } from '@/cli/domain/ports/presenters/i-member-presenter';
import { printableJson, printableText } from '@/cli/domain/utils/terminal-text';

import { tableLines } from './case-table';
import { CliTheme } from './cli-theme';

/** What stands for nothing in a table. */
const NONE = '-';
/** A cell names up to this many permissions and counts more of them. */
const NAMED_IN_A_CELL = 3;

/** `editor`, `none`, or `custom, 19 permissions`. */
export function accessWords({ role, permissions }: AccessChange['now']): string {
  const count = `${permissions.length} ${permissions.length === 1 ? 'permission' : 'permissions'}`;
  if (role === null) return count;
  return role === 'custom' ? `custom, ${count}` : role;
}

/** `on Bakery Demo`, `on every project`, or `on the account`. */
export function placeWords(place: AccessPlace, nameOf: ProjectNameOf): string {
  if (place.kind === 'project') return `on ${printableText(nameOf(place.projectId))}`;
  return place.kind === 'everyProject' ? 'on every project' : 'on the account';
}

/** `Also given, because brief:comment needs it: brief:read`. A reason that this version does not know stays out. */
export function consequenceWords({ given, taken }: Pick<AccessChange, 'given' | 'taken'>): readonly string[] {
  const line = (what: string, { because, permissions }: PermissionConsequence, reason: string): string => (
    `${what}${because.length === 0 ? '' : `, because ${reason}`}: ${permissions.join(', ')}`);
  return [
    ...given.map((group) => line('Also given', group, `${group.because.join(' and ')} ${group.because.length > 1 ? 'need' : 'needs'} ${pronoun(group)}`)),
    ...taken.map((group) => line('Also taken away', group, `${pronoun(group) === 'it' ? 'it needs' : 'they need'} ${group.because.join(' and ')}`)),
  ];
}

function pronoun({ permissions }: PermissionConsequence): 'it' | 'them' {
  return permissions.length === 1 ? 'it' : 'them';
}

/** The rows of `walde member list`. */
export function memberRows(members: readonly Member[], nameOf: ProjectNameOf): readonly (readonly string[])[] {
  return members.map(({ email, state, owner, access }) => (owner
    ? [email, 'owner', 'everything', 'everything']
    : [email, state, projectsCell(access.everyProject, access.projects, nameOf), accountCell(access.account)]));
}

function projectsCell(everyProject: AccessLine, projects: Readonly<Record<string, AccessLine>>, nameOf: ProjectNameOf): string {
  const general = everyProject.role === 'none' ? [] : [`*: ${everyProject.role}`];
  return [...general, ...Object.entries(projects).map(([projectId, { role }]) => `${nameOf(projectId)}: ${role}`)].join(', ') || NONE;
}

function accountCell(permissions: readonly string[]): string {
  return permissions.length > NAMED_IN_A_CELL ? `${permissions.length} of ${ACCOUNT_PERMISSIONS.length}` : permissions.join(', ') || NONE;
}

/** One row for each resource, with the verbs of the permissions on it. */
export function resourceRows(permissions: readonly string[]): readonly (readonly string[])[] {
  return resourcesOf(permissions.map((name) => ({ name })))
    .map((resource) => [resource, permissions.filter((name) => resourceOf(name) === resource).map((name) => name.slice(resource.length + 1)).join(', ')]);
}

/** The lines of `walde member`. An error goes to stderr as `Error: <sentence>` and sets exit code 1. */
export class MemberPresenterV1 implements IMemberPresenter {
  constructor(private readonly io: {
    readonly prompt: IPromptComponent;
    readonly write: (text: string) => void;
    readonly writeError: (text: string) => void;
  }) {}

  presentJson(value: unknown): void {
    this.line(printableJson(value, 'one-line'));
  }

  presentMembers(members: readonly Member[], nameOf: ProjectNameOf): void {
    this.table(['Email', 'State', 'Projects', 'Account'], memberRows(members, nameOf));
  }

  presentPerson(person: ShownPerson, nameOf: ProjectNameOf): void {
    this.presentHeading(person);
    if (person.owner) {
      this.line('Owner of the account, with every permission.');
      return;
    }
    if (person.state === 'invited') this.line('Invited, and has not signed in yet.');
    const { everyProject, projects, account } = person.access;
    const own = Object.entries(projects).map(([projectId, line]) => [nameOf(projectId), projectId, accessWords(line)]);
    this.line('');
    this.table(['Project', 'Id', 'Access'], [...own, [own.length === 0 ? 'Every project' : 'Every other project', '', accessWords(everyProject)]]);
    this.line('');
    if (account.length === 0) this.line('No permissions on the account.');
    else this.table(['Account', 'Can'], resourceRows(account));
  }

  presentProjectAccess(person: ShownPerson, { projectId, line, isGeneral }: ShownProjectAccess, nameOf: ProjectNameOf): void {
    this.presentHeading(person);
    const words = person.owner ? 'owner, with every permission' : `${accessWords(line)}${isGeneral ? ', as on every project without its own access' : ''}`;
    this.line(`${CliTheme.accent(printableText(nameOf(projectId)))}  ${projectId}  ${words}`);
    if (line.permissions.length === 0) return;
    this.line('');
    this.table(['Resource', 'Can'], resourceRows(line.permissions));
  }

  presentPermissions({ project, account }: PermissionCatalog): void {
    if (project.length > 0) {
      this.table(['Permission', 'Allows', 'Viewer', 'Editor', 'Developer', 'Admin'], project.map(({ name, text, roles }) => (
        [name, text, ...PROJECT_ROLES.map((role) => ((roles as readonly ProjectRole[]).includes(role) ? 'yes' : NONE))])));
    }
    if (project.length > 0 && account.length > 0) this.line('');
    if (account.length > 0) this.table(['On the account', 'Allows'], account.map(({ name, text }) => [name, text]));
  }

  presentInvited({ account, ...change }: AccessChange & { readonly account: readonly string[] }, nameOf: ProjectNameOf): void {
    const { email, now, place } = change;
    const access = now.role === 'custom' ? `with ${accessWords({ ...now, role: null })}` : `as ${now.role}`;
    this.done(now.role === 'none' ? `Invited ${email}, without access to a project` : `Invited ${email} ${access} ${placeWords(place, nameOf)}`);
    if (account.length > 0) this.line(`  On the account: ${account.join(', ')}`);
    this.presentConsequences(change);
  }

  presentInvitedAgain(email: string): void {
    this.done(`${email} was invited before. They got a new password by email, and their access stays as it was.`);
  }

  presentChange(change: AccessChange, nameOf: ProjectNameOf): void {
    this.done(`${change.email} ${placeWords(change.place, nameOf)}: ${accessWords(change.now)}`);
    this.presentConsequences(change);
  }

  presentNotApplied(): void {
    this.line("Walde saves roles and permissions but doesn't apply them yet, except member:*. For now, every member can open all projects and change their sites.");
  }

  async confirmRemoval(email: string): Promise<boolean> {
    return await this.io.prompt.confirm(`Remove ${printableText(email)} from this account? They lose access within an hour.`, false, { skipFlag: '--yes' });
  }

  presentRemovalDeclined(): void {
    this.line(CliTheme.soft('Nothing changed.'));
  }

  presentRemoved(email: string): void {
    this.done(`Removed ${email}`);
  }

  presentError(error: Error): void {
    this.io.writeError(`${CliTheme.error(`Error: ${printableText(error.message)}`)}\n`);
    process.exitCode = 1;
  }

  private presentHeading({ email, firstName, lastName }: ShownPerson): void {
    const name = `${firstName} ${lastName}`.trim();
    this.line(name === '' ? CliTheme.accent(printableText(email)) : `${CliTheme.accent(printableText(name))}  ${printableText(email)}`);
  }

  private presentConsequences(change: AccessChange): void {
    for (const words of consequenceWords(change)) this.line(CliTheme.soft(`  ${words}`));
  }

  private table(head: readonly string[], rows: readonly (readonly string[])[]): void {
    const [first, ...others] = tableLines(head, rows);
    this.line(CliTheme.soft(first!));
    for (const line of others) this.line(line);
  }

  private done(text: string): void {
    this.line(`${CliTheme.accent('✓')} ${printableText(text)}`);
  }

  private line(text: string): void {
    this.io.write(`${text}\n`);
  }
}
