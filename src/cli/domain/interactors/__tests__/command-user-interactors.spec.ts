import { describe, expect, it, vi } from 'vitest';
import { err, ok, type SiteUserSummary } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';
import { formatUserListOutput, UserPresenterV1 } from '@/cli/infra/presenters/user-presenter-v1';
import { CommandUserAddGroup } from '../command-user-add-group';
import { CommandUserCreate } from '../command-user-create';
import { CommandUserDelete } from '../command-user-delete';
import { CommandUserDisable } from '../command-user-disable';
import { CommandUserEnable } from '../command-user-enable';
import { CommandUserList } from '../command-user-list';
import { CommandUserRemoveGroup } from '../command-user-remove-group';
import { CommandUserResetPassword } from '../command-user-reset-password';
import { CommandUserUpdate } from '../command-user-update';
import type { ResolvedUserPoolTarget, ResolveUserPoolTarget } from '../resolve-user-pool-target';

function makeStubPresenter(confirmResult = true): IUserPresenter & {
  readonly calls: Array<{ method: string; arg: unknown }>;
} {
  const calls: Array<{ method: string; arg: unknown }> = [];
  return {
    calls,
    presentInvitedUser: (arg) => calls.push({ method: 'presentInvitedUser', arg }),
    presentUserList: (arg) => calls.push({ method: 'presentUserList', arg }),
    presentGroupAdded: (arg) => calls.push({ method: 'presentGroupAdded', arg }),
    presentGroupRemoved: (arg) => calls.push({ method: 'presentGroupRemoved', arg }),
    presentUserUpdated: (arg) => calls.push({ method: 'presentUserUpdated', arg }),
    presentUserDisabled: (arg) => calls.push({ method: 'presentUserDisabled', arg }),
    presentUserEnabled: (arg) => calls.push({ method: 'presentUserEnabled', arg }),
    presentPasswordReset: (arg) => calls.push({ method: 'presentPasswordReset', arg }),
    confirmDelete: async (arg) => {
      calls.push({ method: 'confirmDelete', arg });
      return confirmResult;
    },
    presentDeleteCancelled: () => calls.push({ method: 'presentDeleteCancelled', arg: undefined }),
    presentUserDeleted: (arg) => calls.push({ method: 'presentUserDeleted', arg }),
  };
}

const SAMPLE_USER: SiteUserSummary = {
  id: '6f1c2a8e-0b7d-4a51-9c3e-2d8f5b9a1e47',
  username: 'alice@acme.com',
  email: 'alice@acme.com',
  emailVerified: true,
  name: 'Alice',
  language: '',
  status: 'invited',
  enabled: true,
  attributes: {},
  createdAt: '2026-12-13T10:02:11.000Z',
  updatedAt: '2026-12-13T10:02:11.000Z',
};

describe('CommandUser* interactors', () => {
  it('CommandUserCreate invites deployed and --local users with attributes and groups, echoing the stored email', async () => {
    const presenter = makeStubPresenter();
    const createResolve = vi.fn(async () => ok({ user: SAMPLE_USER, groups: ['admin'] }));
    const groupsFn = vi.fn(() => ({ create: () => ({ resolve: createResolve }) }));
    const profileFn = vi.fn(() => ({ groups: groupsFn, create: () => ({ resolve: createResolve }) }));

    const deployedTarget: ResolvedUserPoolTarget = {
      mode: 'deployed',
      siteId: 'site-1',
      poolName: 'users',
      walde: {
        site: () => ({
          userPool: () => ({
            user: () => ({ profile: profileFn }),
          }),
        }),
      } as never,
    };

    const resolver = { execute: vi.fn(async () => deployedTarget) } as unknown as ResolveUserPoolTarget;
    // Typed with capitals: the confirmation echoes the address the pool stored.
    await new CommandUserCreate(resolver, presenter).execute({
      email: 'Alice@Acme.com',
      name: 'Alice',
      language: 'it',
      groups: ['admin'],
      attributes: ['department=Eng'],
      local: false,
    });

    expect(profileFn).toHaveBeenCalledWith({ name: 'Alice', language: 'it', attributes: { department: 'Eng' } });
    expect(groupsFn).toHaveBeenCalledWith('admin');
    expect(presenter.calls).toEqual([
      {
        method: 'presentInvitedUser',
        arg: {
          email: 'alice@acme.com',
          pool: 'users',
          groups: ['admin'],
          local: false,
          localLines: [],
        },
      },
    ]);

    // Invalid --attribute format refused before target resolution.
    await expect(
      new CommandUserCreate(resolver, presenter).execute({
        email: 'alice@acme.com',
        groups: [],
        attributes: ['missing-equals'],
        local: false,
      }),
    ).rejects.toThrow(UserError);
  });

  it('CommandUserUpdate changes what an option names, on a site and in a local pool', async () => {
    const presenter = makeStubPresenter();
    const update = vi.fn(async () => ok(undefined));
    const user = vi.fn(() => ({ profile }));
    const profile = vi.fn(() => ({ update: () => ({ resolve: update }) }));
    const localUserPool = vi.fn(() => ({ user }));
    const targets = [
      { mode: 'deployed', siteId: 'site-1', poolName: 'users', walde: { site: () => ({ userPool: () => ({ user }) }) } },
      { mode: 'local', workspaceRoot: '/work', poolName: 'users' },
    ];
    const execute = vi.fn(async () => targets.shift());
    const command = new CommandUserUpdate({ execute } as unknown as ResolveUserPoolTarget, presenter, (() => ({ localUserPool })) as never);

    await command.execute({ email: 'alice@acme.com', language: 'it', local: false });
    await command.execute({ id: 'sub-1', name: 'Alice Smith', language: 'en', local: true });

    expect(user.mock.calls).toEqual([[{ email: 'alice@acme.com' }], [{ id: 'sub-1' }]]);
    expect(profile.mock.calls).toEqual([[{ name: undefined, language: 'it' }], [{ name: 'Alice Smith', language: 'en' }]]);
    expect(localUserPool).toHaveBeenCalledWith({ path: '/work', name: 'users' });
    expect(presenter.calls).toEqual([
      { method: 'presentUserUpdated', arg: { user: 'alice@acme.com', pool: 'users' } },
      { method: 'presentUserUpdated', arg: { user: 'sub-1', pool: 'users' } },
    ]);
  });

  it('CommandUserUpdate refuses a wrong option before it looks for the site, and passes a refusal on', async () => {
    const presenter = makeStubPresenter();
    const user = { profile: () => ({ update: () => ({ resolve: async () => err('user-pool/user-not-found: No such user.') }) }) };
    const execute = vi.fn(async () => ({ mode: 'deployed', siteId: 'site-1', poolName: 'users', walde: { site: () => ({ userPool: () => ({ user: () => user }) }) } }));
    const command = new CommandUserUpdate({ execute } as unknown as ResolveUserPoolTarget, presenter);

    await expect(command.execute({ email: 'alice@acme.com', language: 'Italian', local: false })).rejects.toThrow('"Italian" is not a language. A language is two small letters, such as it.');
    await expect(command.execute({ email: 'alice@acme.com', local: false })).rejects.toThrow('Say what to change with --name <name> or --language <language>.');
    expect(execute).not.toHaveBeenCalled();
    await expect(command.execute({ email: 'alice@acme.com', language: 'it', local: false })).rejects.toThrow('user-pool/user-not-found: No such user.');
    expect(presenter.calls).toEqual([]);
  });

  it('CommandUserList walks every page via cursor until nextCursor is empty', async () => {
    const presenter = makeStubPresenter();
    const user2: SiteUserSummary = { ...SAMPLE_USER, id: 'sub-2', email: 'bob@acme.com', username: 'bob@acme.com' };
    const cursorFn = vi.fn((c: string) => ({
      resolve: vi.fn(async () =>
        c === ''
          ? ok({ items: [SAMPLE_USER], nextCursor: 'page-2' })
          : ok({ items: [user2], nextCursor: '' }),
      ),
    }));
    const target: ResolvedUserPoolTarget = {
      mode: 'deployed',
      siteId: 'site-1',
      poolName: 'users',
      walde: {
        site: () => ({ userPool: () => ({ users: () => ({ cursor: cursorFn }) }) }),
      } as never,
    };
    const resolver = { execute: vi.fn(async () => target) } as unknown as ResolveUserPoolTarget;

    await new CommandUserList(resolver, presenter).execute({ local: false });
    expect(cursorFn).toHaveBeenCalledWith('');
    expect(cursorFn).toHaveBeenCalledWith('page-2');
    expect(presenter.calls[0]).toEqual({
      method: 'presentUserList',
      arg: { pool: 'users', users: [SAMPLE_USER, user2] },
    });
  });

  it('runs add-group, remove-group, disable, enable, reset-password, and delete (respecting --confirm and prompt)', async () => {
    const addResolve = vi.fn(async () => ok(undefined));
    const removeResolve = vi.fn(async () => ok(undefined));
    const disableResolve = vi.fn(async () => ok(undefined));
    const enableResolve = vi.fn(async () => ok(undefined));
    const resetResolve = vi.fn(async () => ok(undefined));
    const deleteResolve = vi.fn(async () => ok(undefined));

    const target: ResolvedUserPoolTarget = {
      mode: 'deployed',
      siteId: 'site-1',
      poolName: 'users',
      walde: {
        site: () => ({
          userPool: () => ({
            user: () => ({
              group: () => ({
                add: () => ({ resolve: addResolve }),
                remove: () => ({ resolve: removeResolve }),
              }),
              disable: () => ({ resolve: disableResolve }),
              enable: () => ({ resolve: enableResolve }),
              resetPassword: () => ({ resolve: resetResolve }),
              delete: () => ({ resolve: deleteResolve }),
            }),
          }),
        }),
      } as never,
    };
    const resolver = { execute: vi.fn(async () => target) } as unknown as ResolveUserPoolTarget;
    const presenter = makeStubPresenter(false);

    // Selector validation: neither or both rejected.
    await expect(
      new CommandUserDisable(resolver, presenter).execute({ local: false }),
    ).rejects.toThrow(UserError);
    await expect(
      new CommandUserDisable(resolver, presenter).execute({
        local: false,
        email: 'a@b.com',
        id: 'sub-1',
      }),
    ).rejects.toThrow(UserError);

    await new CommandUserAddGroup(resolver, presenter).execute({
      local: false,
      email: 'bob@acme.com',
      group: 'editor',
    });
    await new CommandUserRemoveGroup(resolver, presenter).execute({
      local: false,
      id: 'sub-2',
      group: 'editor',
    });
    await new CommandUserDisable(resolver, presenter).execute({ local: false, email: 'bob@acme.com' });
    await new CommandUserEnable(resolver, presenter).execute({ local: false, email: 'bob@acme.com' });
    await new CommandUserResetPassword(resolver, presenter).execute({
      local: false,
      email: 'bob@acme.com',
    });

    // Delete without --confirm when user declines prompt -> does NOT call delete.
    await new CommandUserDelete(resolver, presenter).execute({
      local: false,
      email: 'bob@acme.com',
      confirm: false,
    });
    expect(deleteResolve).not.toHaveBeenCalled();

    // Delete with --confirm skips prompt and deletes.
    await new CommandUserDelete(resolver, presenter).execute({
      local: false,
      email: 'bob@acme.com',
      confirm: true,
    });
    expect(deleteResolve).toHaveBeenCalledTimes(1);

    expect(presenter.calls.map((c) => c.method)).toEqual([
      'presentGroupAdded',
      'presentGroupRemoved',
      'presentUserDisabled',
      'presentUserEnabled',
      'presentPasswordReset',
      'confirmDelete',
      'presentDeleteCancelled',
      'presentUserDeleted',
    ]);
  });

  it('UserPresenterV1 formats every output line and empty/non-empty list table per spec', () => {
    const logs: string[] = [];
    const spy = vi.spyOn(console, 'log').mockImplementation((msg: unknown) => {
      logs.push(String(msg));
    });

    try {
      const presenter = new UserPresenterV1({ confirm: vi.fn(async () => true) } as never);
      presenter.presentInvitedUser({
        email: 'alice@acme.com',
        pool: 'users',
        groups: ['admin'],
        local: false,
        localLines: [],
      });
      presenter.presentInvitedUser({
        email: 'bob@acme.com',
        pool: 'users',
        groups: [],
        local: false,
        localLines: [],
      });
      presenter.presentInvitedUser({
        email: 'admin@example.com',
        pool: 'users',
        groups: ['admin'],
        local: true,
        localLines: ['Local auth (users): temporary password for admin@example.com is 7Qm-pR4x-Lz2w'],
      });
      presenter.presentGroupAdded({ user: 'bob@acme.com', group: 'editor', pool: 'users' });
      presenter.presentGroupRemoved({ user: 'bob@acme.com', group: 'editor', pool: 'users' });
      presenter.presentUserDisabled({ user: 'bob@acme.com', pool: 'users' });
      presenter.presentUserEnabled({ user: 'bob@acme.com', pool: 'users' });
      presenter.presentPasswordReset({
        user: 'bob@acme.com',
        pool: 'users',
        local: false,
        localLines: [],
      });
      presenter.presentPasswordReset({
        user: 'bob@acme.com',
        pool: 'users',
        local: true,
        localLines: ['Local auth (users): password reset code for bob@acme.com is 193847'],
      });
      presenter.presentUserDeleted({ user: 'bob@acme.com', pool: 'users' });

      expect(logs).toEqual([
        "Invited user alice@acme.com in pool 'users' (groups: admin). Temporary password emailed.",
        "Invited user bob@acme.com in pool 'users' (no groups). Temporary password emailed.",
        "Invited local user admin@example.com in pool 'users' (groups: admin)",
        'Local auth (users): temporary password for admin@example.com is 7Qm-pR4x-Lz2w',
        "Added bob@acme.com to group 'editor' in pool 'users'.",
        "Removed bob@acme.com from group 'editor' in pool 'users'.",
        "Disabled bob@acme.com in pool 'users'.",
        "Enabled bob@acme.com in pool 'users'.",
        "Sent a password reset code to bob@acme.com in pool 'users'.",
        'Local auth (users): password reset code for bob@acme.com is 193847',
        "Deleted user bob@acme.com from pool 'users'.",
      ]);

      expect(formatUserListOutput('users', [])).toBe("No users in pool 'users'.");
      const table = formatUserListOutput('users', [SAMPLE_USER]);
      expect(table).toContain('Pool: users');
      expect(table).toContain('EMAIL');
      expect(table).toContain('ID');
      expect(table).toContain('STATUS');
      expect(table).toContain('ENABLED');
      expect(table).toContain('CREATED');
      expect(table).not.toContain('USERNAME');
      expect(table).toContain('alice@acme.com');
    } finally {
      spy.mockRestore();
    }
  });
});
