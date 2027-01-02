import { Command } from 'commander';

import { type CredentialsProvider, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { CommandMemberChange, type LineOption } from '@/cli/domain/interactors/member/command-member-change';
import { CommandMemberRead } from '@/cli/domain/interactors/member/command-member-read';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { AccessPlace, IMemberPresenter } from '@/cli/domain/ports/presenters/i-member-presenter';
import { withCommonOptions } from '@/cli/infra/commands/common-options';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { Runtime } from '@/cli/infra/runtime';

export type MemberCommandGroupDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
};

const PROJECT = ['--project <projectId>', 'On this project'] as const;
const ALL_PROJECTS = ['--all-projects', 'On every project without access of its own, also one that is created later'] as const;
const ROLE = ['--role <role>', 'viewer, editor, developer, admin, or none'] as const;
const PERMISSIONS = ['--permissions <list>', 'Exactly these permissions, such as post:*,brief:comment'] as const;
const LIST = ['<list>', 'Permissions separated by commas, such as post:*,brief:comment'] as const;
const EMAIL = ['<email>', 'The address that the member was invited under'] as const;
const JSON_OPTION = ['--json', 'Print it as JSON'] as const;

interface PlaceOptions {
  readonly project?: string;
  readonly allProjects?: boolean;
}

interface LineOptions {
  readonly role?: string;
  readonly permissions?: string;
}

/**
 * Creates the `member` command group: the people of your account, and what
 * each of them may do. `walde user` is about the users of a site.
 *
 *   - `member list`        — everybody, and where they have access
 *   - `member show`        — what one member may do, or what you may do
 *   - `member permissions` — every permission, and the roles that hold it
 *   - `member invite`      — invite somebody with an access
 *   - `member set`         — replace what a member may do in one place
 *   - `member allow`       — add permissions
 *   - `member deny`        — take permissions away
 *   - `member unset`       — remove the access of its own that a project has
 *   - `member remove`      — remove somebody from the account
 */
export function createMemberCommandGroup(deps: MemberCommandGroupDependencies): Command {
  const reading = async (run: (command: CommandMemberRead) => Promise<void> | void) => await runMember(async (presenter) => await run(new CommandMemberRead(deps, presenter)));
  const changing = async (run: (command: CommandMemberChange) => Promise<void>) => await runMember(async (presenter) => await run(new CommandMemberChange(deps, presenter)));

  const list = new Command('list')
    .description('Everybody in your account, and where they have access')
    .option(...JSON_OPTION)
    .action(async ({ json }: { json?: boolean }) => await reading(async (command) => await command.list({ json: json === true })));
  const show = new Command('show')
    .description('What a member may do, or without an email what you may do')
    .argument('[email]', EMAIL[1])
    .option('--project <projectId>', 'Every permission on this project')
    .option(...JSON_OPTION)
    .action(async (email: string | undefined, { project, json }: { project?: string; json?: boolean }) => (
      await reading(async (command) => await command.show({ email, project, json: json === true }))));
  const permissions = new Command('permissions')
    .description('Every permission, and the roles that hold it')
    .option('--resource <names>', 'Only the permissions of these resources, such as post,secret')
    .option('--role <role>', 'Only the permissions that this role holds')
    .option(...JSON_OPTION)
    .action(async ({ resource, role, json }: { resource?: string; role?: string; json?: boolean }) => (
      await reading((command) => command.permissions({ resource, role, json: json === true }))));

  const invite = new Command('invite')
    .description('Invite somebody into your account with an access')
    .argument('<email>', 'The address that gets the invitation')
    .option(...PROJECT)
    .option(...ALL_PROJECTS)
    .option(...ROLE)
    .option(...PERMISSIONS)
    .option('--account <list>', 'Permissions on the account, such as usage:read')
    .action(async (email: string, options: PlaceOptions & LineOptions & { account?: string }) => (
      await changing(async (command) => await command.invite({ email, place: projectPlaceOf(options), line: lineOf(options), account: options.account }))));
  const set = new Command('set')
    .description('Replace what a member may do on a project, on every project, or on the account')
    .argument(...EMAIL)
    .option(...PROJECT)
    .option(...ALL_PROJECTS)
    .option(...ROLE)
    .option(...PERMISSIONS)
    .option('--account <list>', 'Exactly these permissions on the account; "" takes them all away')
    .action(async (email: string, options: PlaceOptions & LineOptions & { account?: string }) => await changing(async (command) => {
      if (options.account === undefined) return await command.setLine({ email, place: projectPlaceOf(options), line: lineOf(options) });
      if ([options.project, options.allProjects, options.role, options.permissions].some((option) => option !== undefined)) {
        throw new UserError('--account stands alone. Set the access to projects with a command of its own.');
      }
      return await command.setAccount({ email, permissions: options.account });
    }));
  const allow = new Command('allow')
    .description('Add permissions to what a member may do')
    .argument(...EMAIL)
    .argument(...LIST)
    .option(...PROJECT)
    .option(...ALL_PROJECTS)
    .option('--account', 'On the account')
    .action(async (email: string, list: string, options: PlaceOptions & { account?: boolean }) => (
      await changing(async (command) => await command.allow({ email, permissions: list, place: placeOf(options) }))));
  const deny = new Command('deny')
    .description('Take permissions away from a member')
    .argument(...EMAIL)
    .argument(...LIST)
    .option(...PROJECT)
    .option(...ALL_PROJECTS)
    .option('--account', 'On the account')
    .action(async (email: string, list: string, options: PlaceOptions & { account?: boolean }) => (
      await changing(async (command) => await command.deny({ email, permissions: list, place: placeOf(options) }))));
  const unset = new Command('unset')
    .description('Remove the access of its own that a member has on a project, so that the one for every project counts')
    .argument(...EMAIL)
    .requiredOption('--project <projectId>', 'The project')
    .action(async (email: string, { project }: { project: string }) => await changing(async (command) => await command.unset({ email, projectId: project })));
  const remove = new Command('remove')
    .description('Remove a member from your account')
    .argument(...EMAIL)
    .option('--yes', 'Skip the confirmation')
    .action(async (email: string, { yes }: { yes?: boolean }) => await changing(async (command) => await command.remove({ email, yes: yes === true })));

  const group = new Command('member').description('The people of your account, and what each of them may do');
  for (const command of [list, show, permissions, invite, set, allow, deny, unset, remove]) group.addCommand(withCommonOptions(command));
  return group;
}

function projectPlaceOf(options: PlaceOptions): Exclude<AccessPlace, { readonly kind: 'account' }> {
  if ((options.project === undefined) === (options.allProjects !== true)) throw new UserError('Pass either --project <projectId> or --all-projects.');
  return options.project === undefined ? { kind: 'everyProject' } : { kind: 'project', projectId: options.project };
}

function placeOf({ account, ...options }: PlaceOptions & { readonly account?: boolean }): AccessPlace {
  const named = [options.project !== undefined, options.allProjects === true, account === true].filter(Boolean).length;
  if (named !== 1) throw new UserError('Pass one of --project <projectId>, --all-projects, and --account.');
  return account === true ? { kind: 'account' } : projectPlaceOf(options);
}

function lineOf({ role, permissions }: LineOptions): LineOption {
  if ((role === undefined) === (permissions === undefined)) throw new UserError('Pass either --role <role> or --permissions <list>.');
  return role === undefined ? { permissions: permissions! } : { role };
}

/** A user error or an SDK error prints `Error: <sentence>` and exits 1; anything else goes to the runtime. */
async function runMember(run: (presenter: IMemberPresenter) => Promise<void>): Promise<void> {
  const presenter = PresenterFactory.createMemberPresenter();
  await new Runtime().run(async () => {
    try {
      await run(presenter);
    } catch (error) {
      if (!(error instanceof UserError || error instanceof WaldeError)) throw error;
      presenter.presentError(error);
    }
  });
}
