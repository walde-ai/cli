import type { AccessLineInput, Member, MemberEveryProjectFuture, MemberProjectFuture, ProjectRole, WaldeAdmin } from '@walde.ai/sdk';

import { accountPermissionsOf, alsoGiven, alsoTaken, type PermissionConsequence, projectPermissionsOf } from '@/cli/domain/entities/permission-list';
import { UserError } from '@/cli/domain/exceptions';
import type { AccessChange, AccessPlace, IMemberPresenter } from '@/cli/domain/ports/presenters/i-member-presenter';

import { type MemberCommandDependencies, openMemberAdmin, readProjectNames, resolved } from './member-command-context';

type ProjectPlace = Exclude<AccessPlace, { readonly kind: 'account' }>;

/** A role by name, or a comma-separated list of permissions. */
export type LineOption = { readonly role: string } | { readonly permissions: string };

/** What `walde member` changes: who belongs to the account, and what each of them may do. */
export class CommandMemberChange {
  constructor(private readonly deps: MemberCommandDependencies, private readonly presenter: IMemberPresenter) {}

  async invite({ email, place, line, account }: { readonly email: string; readonly place: ProjectPlace; readonly line: LineOption; readonly account?: string }): Promise<void> {
    const access = stated(line);
    const onAccount = account === undefined ? [] : accountPermissionsOf(account);
    const walde = await openMemberAdmin(this.deps);
    const { alreadyInvited, ...member } = await resolved(walde.members().invite({ email, access: { ...accessAt(place, access), account: onAccount } }));
    if (alreadyInvited) {
      this.presenter.presentInvitedAgain(member.email);
      return await this.presentWhetherApplied(walde);
    }
    const now = held(member, place);
    const given = [...givenWith(access.permissions, now.permissions), ...givenWith(onAccount, member.access.account)];
    this.presenter.presentInvited({ email: member.email, place, now, account: member.access.account, given, taken: [] }, await readProjectNames(walde));
    await this.presentWhetherApplied(walde);
  }

  async setLine({ email, place, line }: { readonly email: string; readonly place: ProjectPlace; readonly line: LineOption }): Promise<void> {
    const access = stated(line);
    const walde = await openMemberAdmin(this.deps);
    const chain = lineOf(walde, email, place);
    const member = await resolved(access.permissions === undefined ? chain.setRole(access.role) : chain.setPermissions(access.permissions));
    const now = held(member, place);
    await this.present(walde, { email: member.email, place, now, given: givenWith(access.permissions, now.permissions), taken: [] });
  }

  async setAccount({ email, permissions }: { readonly email: string; readonly permissions: string }): Promise<void> {
    const named = accountPermissionsOf(permissions);
    const walde = await openMemberAdmin(this.deps);
    const member = await resolved(walde.member({ email }).account().setPermissions(named));
    const now = held(member, { kind: 'account' });
    await this.present(walde, { email: member.email, place: { kind: 'account' }, now, given: givenWith(named, now.permissions), taken: [] });
  }

  async allow({ email, place, permissions }: { readonly email: string; readonly place: AccessPlace; readonly permissions: string }): Promise<void> {
    const walde = await openMemberAdmin(this.deps);
    const { member, before, named } = await this.change({ walde, email, place, permissions, how: 'allow' });
    const now = held(member, place);
    await this.present(walde, { email: member.email, place, now, given: alsoGiven({ named, before, after: now.permissions }), taken: [] });
  }

  async deny({ email, place, permissions }: { readonly email: string; readonly place: AccessPlace; readonly permissions: string }): Promise<void> {
    const walde = await openMemberAdmin(this.deps);
    const { member, before, named } = await this.change({ walde, email, place, permissions, how: 'deny' });
    const now = held(member, place);
    await this.present(walde, { email: member.email, place, now, given: [], taken: alsoTaken({ named, before, after: now.permissions }) });
  }

  /** Removes the line of a project, so that the general one counts there too. */
  async unset({ email, projectId }: { readonly email: string; readonly projectId: string }): Promise<void> {
    const walde = await openMemberAdmin(this.deps);
    const place: ProjectPlace = { kind: 'project', projectId };
    const member = await resolved(walde.member({ email }).project({ id: projectId }).unset());
    await this.present(walde, { email: member.email, place, now: held(member, place), given: [], taken: [] });
  }

  async remove({ email, yes }: { readonly email: string; readonly yes: boolean }): Promise<void> {
    const walde = await openMemberAdmin(this.deps);
    if (!yes && !(await this.presenter.confirmRemoval(email))) return this.presenter.presentRemovalDeclined();
    await resolved(walde.member({ email }).remove());
    this.presenter.presentRemoved(email);
  }

  private async change({ walde, email, place, permissions, how }: {
    readonly walde: WaldeAdmin; readonly email: string; readonly place: AccessPlace; readonly permissions: string; readonly how: 'allow' | 'deny';
  }): Promise<{ readonly member: Member; readonly before: readonly string[]; readonly named: readonly string[] }> {
    const change = place.kind === 'account'
      ? withNamed(accountPermissionsOf(permissions), (named) => walde.member({ email }).account()[how](named))
      : withNamed(projectPermissionsOf(permissions), (named) => lineOf(walde, email, place)[how](named));
    // Read first, to tell what came or went beside the named permissions.
    const before = held(await resolved(walde.member({ email })), place).permissions;
    return { member: await resolved(change.run()), before, named: change.named };
  }

  private async present(walde: WaldeAdmin, change: AccessChange): Promise<void> {
    this.presenter.presentChange(change, await readProjectNames(walde));
    await this.presentWhetherApplied(walde);
  }

  /** The change is made already, so nothing here fails the command: a platform that does not answer counts as one that does not apply the permissions. */
  private async presentWhetherApplied(walde: WaldeAdmin): Promise<void> {
    const own = await walde.me().access().resolve();
    if (own.isErr() || !own.unwrap().allPermissionsApply) this.presenter.presentNotApplied();
  }
}

/** What the platform gave beside a list that replaces what was there. A role has nothing beside it. */
function givenWith(named: readonly string[] | undefined, after: readonly string[]): readonly PermissionConsequence[] {
  return named === undefined ? [] : alsoGiven({ named, before: [], after });
}

function withNamed<P extends string, F>(named: readonly P[], run: (named: readonly P[]) => F): { readonly named: readonly P[]; readonly run: () => F } {
  if (named.length === 0) throw new UserError('Name at least one permission, such as post:update. See them all with: walde member permissions');
  return { named, run: () => run(named) };
}

function stated(line: LineOption): AccessLineInput {
  // The platform refuses a role that does not exist, and names those that do.
  return 'role' in line ? { role: line.role as ProjectRole | 'none' } : { permissions: projectPermissionsOf(line.permissions) };
}

function accessAt(place: ProjectPlace, line: AccessLineInput): { readonly everyProject: AccessLineInput; readonly projects: Readonly<Record<string, AccessLineInput>> } {
  return place.kind === 'everyProject' ? { everyProject: line, projects: {} } : { everyProject: { role: 'none' }, projects: { [place.projectId]: line } };
}

function lineOf(walde: WaldeAdmin, email: string, place: ProjectPlace): MemberEveryProjectFuture | MemberProjectFuture {
  const member = walde.member({ email });
  return place.kind === 'everyProject' ? member.everyProject() : member.project({ id: place.projectId });
}

function held({ access }: Member, place: AccessPlace): AccessChange['now'] {
  if (place.kind === 'account') return { role: null, permissions: access.account };
  return place.kind === 'everyProject' ? access.everyProject : access.projects[place.projectId] ?? access.everyProject;
}
