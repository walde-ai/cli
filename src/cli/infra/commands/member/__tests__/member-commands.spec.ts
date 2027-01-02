import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MakeWaldeAdmin, MemberFuture, MembersFuture, OwnAccess, PROJECT_PERMISSIONS, WaldeError, WaldeMemberError } from '@walde.ai/sdk';
import type { Member, MembersRepository, S3ClientFactory, StatedAccess, StatedAccessLine, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { withCommonOptions } from '@/cli/infra/commands/common-options';
import { createMemberCommandGroup } from '@/cli/infra/commands/member/index';
import { MemberPresenterV1 } from '@/cli/infra/presenters/member-presenter-v1';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

/** The `walde member` group over the SDK's own chains and a platform in memory: what is asked, and every printed line. */

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.gamma.walde.ai', wsEndpoint: 'wss://ws', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory,
};
const NOT_APPLIED = "Walde saves roles and permissions but doesn't apply them yet, except member:*. For now, every member can open all projects and change their sites.";
const PROJECTS = [{ id: 'p-8kq2', name: 'Bakery Demo' }, { id: 'p-9mv4', name: 'Wholesale' }];

function permissionsOf(line: StatedAccessLine): readonly string[] {
  if ('permissions' in line) return line.permissions;
  return PROJECT_PERMISSIONS.filter(({ roles }) => (roles as readonly string[]).includes(line.role)).map(({ name }) => name);
}

const lineOf = (line: StatedAccessLine) => ({ role: 'role' in line ? line.role : 'custom', permissions: permissionsOf(line) }) as Member['access']['everyProject'];

function person(email: string, given: Partial<Member> = {}): Member {
  return {
    email, firstName: '', lastName: '', state: 'active', owner: false, revision: 1,
    access: { everyProject: lineOf({ role: 'none' }), projects: {}, account: [] }, ...given,
  };
}

const MARTA = person('marta@bakery.studio', { owner: true, firstName: 'Marta', lastName: 'Rossi' });
const TOM = person('tom@bakery.studio', {
  firstName: 'Tom', lastName: 'Baker',
  access: {
    everyProject: lineOf({ role: 'none' }),
    projects: { 'p-8kq2': lineOf({ role: 'editor' }), 'p-9mv4': lineOf({ permissions: ['post:read', 'post:update', 'estimate:read', 'estimate:comment', 'asset:write'] }) },
    account: ['usage:read'],
  },
});
const LUCA = person('luca@bakery.studio', { access: { everyProject: lineOf({ role: 'viewer' }), projects: {}, account: ['member:read', 'member:invite', 'usage:read', 'invoice:read'] } });
const NINA = person('nina@freelance.example', { state: 'invited', access: { everyProject: lineOf({ role: 'none' }), projects: { 'p-gone': lineOf({ role: 'viewer' }) }, account: [] } });

/** The platform adds what a permission needs. These tests give only permissions with needs of one step. */
const withNeeds = (names: readonly string[]) => [...new Set(names.flatMap((name) => [...(PROJECT_PERMISSIONS.find((permission) => permission.name === name)?.needs ?? []), name]))];

class PlatformInMemory implements MembersRepository {
  readonly calls: unknown[][] = [];
  refusal: Error | null = null;
  alreadyInvited = false;

  constructor(private readonly members: readonly Member[]) {}

  async list(): Promise<readonly Member[]> {
    return this.members;
  }

  async invite({ email, access }: Parameters<MembersRepository['invite']>[0]): ReturnType<MembersRepository['invite']> {
    this.write('invite', email, access);
    return { ...person(email, { state: 'invited', access: this.stored(access as StatedAccess) }), alreadyInvited: this.alreadyInvited };
  }

  async resendInvite(email: string): Promise<Member> {
    this.write('resendInvite', email);
    return person(email);
  }

  async setAccess({ email, access }: Parameters<MembersRepository['setAccess']>[0]): Promise<Member> {
    this.write('setAccess', email, access);
    return { ...this.members.find((member) => member.email === email)!, access: this.stored(access) };
  }

  async remove(email: string): Promise<void> {
    this.write('remove', email);
  }

  private write(...call: unknown[]): void {
    if (this.refusal !== null) throw this.refusal;
    this.calls.push(call);
  }

  private stored({ everyProject, projects, account }: StatedAccess): Member['access'] {
    const line = (given: StatedAccessLine) => ('role' in given ? lineOf(given) : lineOf({ permissions: withNeeds(given.permissions) }));
    return { everyProject: line(everyProject), projects: Object.fromEntries(Object.entries(projects).map(([id, given]) => [id, line(given)])), account };
  }
}

describe('walde member', () => {
  let platform: PlatformInMemory;
  let printed: string[];
  let errors: string[];
  /** What the platform says about the person who asks; null when it does not answer. */
  let own: OwnAccess | null;
  const confirm = vi.fn<IPromptComponent['confirm']>();

  beforeEach(() => {
    platform = new PlatformInMemory([MARTA, LUCA, TOM, NINA]);
    printed = [];
    errors = [];
    own = new OwnAccess({ owner: false, access: TOM.access });
    confirm.mockReset().mockResolvedValue(true);
    const io = { prompt: { confirm } as unknown as IPromptComponent, write: (text: string) => { printed.push(text); }, writeError: (text: string) => { errors.push(text); } };
    vi.spyOn(PresenterFactory, 'createMemberPresenter').mockReturnValue(new MemberPresenterV1(io));
    const answering = <T>(value: T) => ({ resolve: async () => ({ isErr: () => false, unwrap: () => value }) });
    vi.mocked(MakeWaldeAdmin).mockReturnValue({
      members: () => new MembersFuture({ membersRepo: platform }),
      member: ({ email }: { email: string }) => new MemberFuture({ membersRepo: platform, email }),
      projects: () => ({ list: () => answering(PROJECTS) }),
      me: () => ({ ...answering({ email: TOM.email, firstName: 'Tom', lastName: 'Baker' }), access: () => ({
        resolve: async () => (own === null ? { isErr: () => true, unwrapErr: () => new WaldeError('no answer') } : { isErr: () => false, unwrap: () => own }),
      }) }),
    } as unknown as WaldeAdmin);
  });

  afterEach(() => {
    process.exitCode = undefined;
    vi.restoreAllMocks();
  });

  async function walde(...args: string[]): Promise<string[]> {
    printed = [];
    const group = withCommonOptions(createMemberCommandGroup({ credentialsProvider: {} as never, configLoader: { execute: async () => new Config(SETTINGS) } as never }));
    await group.parseAsync(args, { from: 'user' });
    // eslint-disable-next-line no-control-regex
    return printed.join('').replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, -1);
  }

  const TOM_AS_IT_IS = {
    everyProject: { role: 'none' },
    projects: { 'p-8kq2': { role: 'editor' }, 'p-9mv4': { permissions: ['post:read', 'post:update', 'estimate:read', 'estimate:comment', 'asset:write'] } },
    account: ['usage:read'],
  };

  it('lists who has access, and to what', async () => {
    expect(await walde('list')).toEqual([
      'Email                   State    Projects                                Account',
      'marta@bakery.studio     owner    everything                              everything',
      'luca@bakery.studio      active   *: viewer                               4 of 24',
      'tom@bakery.studio       active   Bakery Demo: editor, Wholesale: custom  usage:read',
      'nina@freelance.example  invited  p-gone: viewer                          -',
    ]);
  });

  it('shows what one member may do', async () => {
    expect(await walde('show', TOM.email)).toEqual([
      'Tom Baker  tom@bakery.studio',
      '',
      'Project              Id      Access',
      'Bakery Demo          p-8kq2  editor',
      'Wholesale            p-9mv4  custom, 5 permissions',
      'Every other project          none',
      '',
      'Account  Can',
      'usage    read',
    ]);
  });

  it('shows somebody who was invited, and the owner', async () => {
    expect((await walde('show', NINA.email)).slice(0, 2)).toEqual(['nina@freelance.example', 'Invited, and has not signed in yet.']);
    expect(await walde('show', MARTA.email)).toEqual(['Marta Rossi  marta@bakery.studio', 'Owner of the account, with every permission.']);
  });

  it('shows what one member may do on a project, resource by resource', async () => {
    expect(await walde('show', TOM.email, '--project', 'p-9mv4')).toEqual([
      'Tom Baker  tom@bakery.studio',
      'Wholesale  p-9mv4  custom, 5 permissions',
      '',
      'Resource  Can',
      'post      read, update',
      'estimate  read, comment',
      'asset     write',
    ]);
  });

  it('shows the access for every project where one has none of its own', async () => {
    expect((await walde('show', LUCA.email, '--project', 'p-9mv4')).slice(0, 2)).toEqual(['luca@bakery.studio', 'Wholesale  p-9mv4  viewer, as on every project without its own access']);
    expect(await walde('show', TOM.email, '--project', 'p-new')).toEqual(['Tom Baker  tom@bakery.studio', 'p-new  p-new  none, as on every project without its own access']);
  });

  it('shows without an email what the person may do, and asks for no list of members', async () => {
    const list = vi.spyOn(platform, 'list');
    expect((await walde('show')).slice(0, 4)).toEqual(['Tom Baker  tom@bakery.studio', '', 'Project              Id      Access', 'Bakery Demo          p-8kq2  editor']);
    expect(list).not.toHaveBeenCalled();
  });

  it('prints each reading as JSON', async () => {
    const jsonOf = async (...args: string[]) => JSON.parse((await walde(...args, '--json')).join('\n'));
    expect(await jsonOf('list')).toEqual({ members: [MARTA, LUCA, TOM, NINA] });
    expect(await jsonOf('show', TOM.email)).toEqual(TOM);
    expect(await jsonOf('show')).toEqual({ email: TOM.email, firstName: 'Tom', lastName: 'Baker', state: null, owner: false, access: TOM.access });
    expect(await jsonOf('show', TOM.email, '--project', 'p-8kq2')).toEqual({ projectId: 'p-8kq2', ...TOM.access.projects['p-8kq2'] });
    expect(await jsonOf('permissions', '--resource', 'invoice')).toEqual({ project: [], account: [expect.objectContaining({ name: 'invoice:read' }), expect.objectContaining({ name: 'invoice:pay' })] });
  });

  it('lists the permissions of the named resources, and the roles that hold them', async () => {
    expect(await walde('permissions', '--resource', 'secret,ledger')).toEqual([
      'Permission      Allows                     Viewer  Editor  Developer  Admin',
      'secret:read     View secret names          -       -       yes        yes',
      'secret:set      Set secrets                -       -       yes        yes',
      'secret:delete   Clear secrets              -       -       yes        yes',
      'ledger:read     View entries and balances  -       -       yes        yes',
      'ledger:post     Post entries               -       -       -          yes',
      'ledger:reverse  Reverse entries            -       -       -          yes',
    ]);
    expect((await walde('permissions', '--resource', 'post,invoice')).slice(-3)).toEqual(['On the account  Allows', 'invoice:read    View and download invoices', 'invoice:pay     Pay outstanding invoices']);
    expect((await walde('permissions', '--role', 'viewer')).slice(1).every((line) => /yes +yes +yes +yes$/.test(line))).toBe(true);
  });

  it.each([
    {
      options: ['--project', 'p-8kq2', '--role', 'viewer'],
      access: { everyProject: { role: 'none' }, projects: { 'p-8kq2': { role: 'viewer' } }, account: [] },
      lines: ['✓ Invited nina@freelance.example as viewer on Bakery Demo'],
    },
    {
      options: ['--all-projects', '--role', 'none', '--account', 'usage:read'],
      access: { everyProject: { role: 'none' }, projects: {}, account: ['usage:read'] },
      lines: ['✓ Invited nina@freelance.example, without access to a project', '  On the account: usage:read'],
    },
    {
      options: ['--project', 'p-9mv4', '--permissions', 'brief:comment'],
      access: { everyProject: { role: 'none' }, projects: { 'p-9mv4': { permissions: ['brief:comment'] } }, account: [] },
      lines: ['✓ Invited nina@freelance.example with 2 permissions on Wholesale', '  Also given, because brief:comment needs it: brief:read'],
    },
  ])('invites with $options, and says that no access applies yet', async ({ options, access, lines }) => {
    expect(await walde('invite', NINA.email, ...options)).toEqual([...lines, NOT_APPLIED]);
    expect(platform.calls).toEqual([['invite', NINA.email, access]]);
  });

  it('says when somebody was invited before', async () => {
    platform.alreadyInvited = true;
    expect(await walde('invite', NINA.email, '--project', 'p-8kq2', '--role', 'admin')).toEqual([
      '✓ nina@freelance.example was invited before. They got a new password by email, and their access stays as it was.',
      NOT_APPLIED,
    ]);
  });

  it('says nothing more once all permissions apply', async () => {
    own = new OwnAccess({ owner: true, access: TOM.access, allPermissionsApply: true });
    const toWholesale = ['--project', 'p-9mv4', '--role', 'editor'];
    expect(await walde('invite', NINA.email, ...toWholesale)).toEqual(['✓ Invited nina@freelance.example as editor on Wholesale']);
    expect(await walde('set', TOM.email, ...toWholesale)).toEqual(['✓ tom@bakery.studio on Wholesale: editor']);
    platform.alreadyInvited = true;
    expect(await walde('invite', NINA.email, ...toWholesale)).toHaveLength(1);
  });

  it('says that they do not apply yet when the platform does not answer, and the change stays a success', async () => {
    own = null;
    expect(await walde('set', TOM.email, '--project', 'p-9mv4', '--role', 'editor')).toEqual(['✓ tom@bakery.studio on Wholesale: editor', NOT_APPLIED]);
    expect([errors, process.exitCode]).toEqual([[], undefined]);
  });

  const onWholesale = (line: object) => ({ projects: { ...TOM_AS_IT_IS.projects, 'p-9mv4': line } });

  it.each([
    { command: 'set', options: ['--project', 'p-9mv4', '--role', 'editor'], change: onWholesale({ role: 'editor' }), lines: ['✓ tom@bakery.studio on Wholesale: editor'] },
    {
      command: 'set', options: ['--all-projects', '--permissions', 'post:*,brief:comment'],
      change: { everyProject: { permissions: ['post:read', 'post:create', 'post:update', 'post:delete', 'post:restore', 'brief:comment'] } },
      lines: ['✓ tom@bakery.studio on every project: custom, 7 permissions', '  Also given, because brief:comment needs it: brief:read'],
    },
    { command: 'set', options: ['--account', ''], change: { account: [] }, lines: ['✓ tom@bakery.studio on the account: 0 permissions'] },
    {
      command: 'allow', options: ['store:read,file:read', '--project', 'p-9mv4'],
      change: onWholesale({ permissions: [...TOM_AS_IT_IS.projects['p-9mv4'].permissions, 'store:read', 'file:read'] }),
      lines: ['✓ tom@bakery.studio on Wholesale: custom, 7 permissions'],
    },
    { command: 'allow', options: ['--account', 'invoice:read'], change: { account: ['usage:read', 'invoice:read'] }, lines: ['✓ tom@bakery.studio on the account: 2 permissions'] },
    {
      command: 'deny', options: ['asset:write,estimate:read', '--project', 'p-9mv4'], change: onWholesale({ permissions: ['post:read', 'post:update'] }),
      lines: ['✓ tom@bakery.studio on Wholesale: custom, 2 permissions', '  Also taken away, because it needs estimate:read: estimate:comment'],
    },
    { command: 'unset', options: ['--project', 'p-9mv4'], change: { projects: { 'p-8kq2': { role: 'editor' } } }, lines: ['✓ tom@bakery.studio on Wholesale: none'] },
  ])('$command $options writes the change, and says what the member has now and that it does not apply yet', async ({ command, options, change, lines }) => {
    expect(await walde(command, TOM.email, ...options)).toEqual([...lines, NOT_APPLIED]);
    expect(platform.calls).toEqual([['setAccess', TOM.email, { ...TOM_AS_IT_IS, ...change }]]);
  });

  it('asks before it removes a member, and not with --yes', async () => {
    expect(await walde('remove', TOM.email)).toEqual(['✓ Removed tom@bakery.studio']);
    expect(confirm).toHaveBeenCalledWith('Remove tom@bakery.studio from this account? They lose access within an hour.', false, { skipFlag: '--yes' });

    confirm.mockClear();
    await walde('remove', TOM.email, '--yes');
    expect(confirm).not.toHaveBeenCalled();
    expect(platform.calls).toEqual([['remove', TOM.email], ['remove', TOM.email]]);

    confirm.mockResolvedValue(false);
    expect(await walde('remove', TOM.email)).toEqual(['Nothing changed.']);
    expect(platform.calls).toHaveLength(2);
  });

  it.each([
    { command: 'invite', options: ['--role', 'viewer'], sentence: 'Pass either --project <projectId> or --all-projects.' },
    { command: 'invite', options: ['--project', 'p-1', '--all-projects', '--role', 'viewer'], sentence: 'Pass either --project <projectId> or --all-projects.' },
    { command: 'set', options: ['--project', 'p-1'], sentence: 'Pass either --role <role> or --permissions <list>.' },
    { command: 'set', options: ['--project', 'p-1', '--role', 'viewer', '--permissions', 'post:read'], sentence: 'Pass either --role <role> or --permissions <list>.' },
    { command: 'set', options: ['--account', 'usage:read', '--project', 'p-1'], sentence: '--account stands alone. Set the access to projects with a command of its own.' },
    { command: 'allow', options: ['post:read'], sentence: 'Pass one of --project <projectId>, --all-projects, and --account.' },
    { command: 'deny', options: ['post:read', '--account', '--all-projects'], sentence: 'Pass one of --project <projectId>, --all-projects, and --account.' },
    { command: 'allow', options: [',', '--all-projects'], sentence: 'Name at least one permission, such as post:update. See them all with: walde member permissions' },
  ])('refuses $command $options and changes nothing', async ({ command, options, sentence }) => {
    await walde(command, TOM.email, ...options);
    expect(errors.join('')).toContain(`Error: ${sentence}`);
    expect(process.exitCode).toBe(1);
    expect(platform.calls).toEqual([]);
  });

  it('prints the refusal of the platform, and exits 1', async () => {
    platform.refusal = new WaldeMemberError('exceeds-own-access', 'You cannot give domain:add on Bakery Demo, because you do not have it.');
    expect(await walde('allow', TOM.email, '--project', 'p-8kq2', 'domain:add')).toEqual([]);
    expect(errors.join('')).toContain('Error: You cannot give domain:add on Bakery Demo, because you do not have it.');
    expect(process.exitCode).toBe(1);
  });

  it.each([
    { options: ['--resource', 'nothing'], sentence: 'Unknown resource "nothing". The resources are post,' },
    { options: ['--role', 'boss'], sentence: 'Unknown role "boss". The roles are viewer, editor, developer, admin.' },
  ])('refuses to list the permissions with $options', async ({ options, sentence }) => {
    await walde('permissions', ...options);
    expect(errors.join('')).toContain(sentence);
  });
});
