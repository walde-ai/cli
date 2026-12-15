import { describe, expect, it, vi } from 'vitest';
import * as sdk from '@walde.ai/sdk';

import { CommandEnvDelete } from '@/cli/domain/interactors/command-env-delete';
import { CommandEnvList } from '@/cli/domain/interactors/command-env-list';
import { CommandEnvPropagate } from '@/cli/domain/interactors/command-env-propagate';
import { CommandEnvRotateKey } from '@/cli/domain/interactors/command-env-rotate-key';
import { CommandEnvSet } from '@/cli/domain/interactors/command-env-set';
import { gitignoreEnvLocalWarning } from '@/cli/domain/interactors/local-env-file-checks';
import type { IEnvPresenter } from '@/cli/domain/ports/presenters/i-env-presenter';

function makeEnvDoc(): sdk.SiteEnvironment {
  return {
    siteId: 'site-1',
    entries: [
      {
        name: 'API_BASE_URL',
        kind: 'variable',
        required: true,
        usedBy: ['track-order'],
        configured: true,
        value: sdk.some('https://api.example.com'),
        updatedAt: '2026-12-12T00:00:00.000Z',
      },
      {
        name: 'STRIPE_KEY',
        kind: 'secret',
        required: true,
        usedBy: ['checkout'],
        configured: false,
        updatedAt: '',
      },
    ],
    propagation: { state: 'APPLIED', revision: 1, appliedRevision: 1, error: '' },
    size: { bytes: 320, limit: 4000 },
  };
}

function mockAdmin(doc: sdk.SiteEnvironment) {
  const setVar = vi.fn(async (_input: unknown) => sdk.ok(doc));
  const setSec = vi.fn(async (_input: unknown) => sdk.ok(doc));
  const delVar = vi.fn(async () => sdk.ok(doc));
  const delSec = vi.fn(async () => sdk.ok(doc));
  const propagate = vi.fn(async () => sdk.ok(doc));
  const rotateKey = vi.fn(async () => sdk.ok(doc));
  const ready = vi.fn(async () => sdk.ok(doc));

  const spy = vi.spyOn(sdk, 'MakeWaldeAdmin').mockReturnValue({
    site: () => ({
      environment: () => ({
        get: () => ({ resolve: async () => sdk.ok(doc) }),
        variable: () => ({
          set: (input: unknown) => ({ resolve: () => setVar(input) }),
          delete: () => ({ resolve: () => delVar() }),
        }),
        secret: () => ({
          set: (input: unknown) => ({ resolve: () => setSec(input) }),
          delete: () => ({ resolve: () => delSec() }),
        }),
        propagate: () => ({ resolve: () => propagate() }),
        rotateKey: () => ({ resolve: () => rotateKey() }),
        ready: () => ({ resolve: () => ready() }),
      }),
    }),
  } as unknown as sdk.WaldeAdmin);

  return { spy, setVar, setSec, delVar, delSec, propagate, rotateKey, ready };
}

function makePresenter(): IEnvPresenter {
  return {
    presentList: vi.fn(),
    presentSaved: vi.fn(),
    presentDeleted: vi.fn(),
    presentPropagated: vi.fn(),
    presentKeyRotated: vi.fn(),
    presentApplied: vi.fn(),
    presentCancelled: vi.fn(),
    presentError: vi.fn(),
    promptSecretValue: vi.fn(async () => 'secret-from-prompt'),
    confirmDelete: vi.fn(async () => false),
    confirmRotateKey: vi.fn(async () => false),
  };
}

const configLoader = {
  execute: async () => ({
    settings: { endpoint: 'http://localhost:3000', clientId: 'c', region: 'eu-central-1' },
    s3ClientFactory: undefined,
  }),
} as any;

const resolveTarget = {
  execute: async () => ({ siteId: 'site-1' }),
} as any;

const workspaceConfigRepo = { findWorkspace: async () => null } as any;
const credentialsProvider = {} as any;

describe('walde env commands', () => {
  it('refuses passing a secret value as a positional CLI argument before any write', async () => {
    const doc = makeEnvDoc();
    const admin = mockAdmin(doc);
    const presenter = makePresenter();
    try {
      const cmd = new CommandEnvSet(
        credentialsProvider,
        workspaceConfigRepo,
        resolveTarget,
        configLoader,
        presenter,
        { isTTY: () => true, readAll: async () => '' },
      );
      await expect(
        cmd.execute({ name: 'STRIPE_KEY', value: 'sk_live_123', siteId: 'site-1' }),
      ).rejects.toThrow(/cannot be passed as a command-line argument.*--from-stdin/);
      expect(admin.setSec).not.toHaveBeenCalled();
    } finally {
      admin.spy.mockRestore();
    }
  });

  it('reads secret from hidden prompt when TTY and from --from-stdin stripping one trailing newline', async () => {
    const doc = makeEnvDoc();
    const admin = mockAdmin(doc);
    const presenter = makePresenter();
    try {
      const cmdTty = new CommandEnvSet(
        credentialsProvider,
        workspaceConfigRepo,
        resolveTarget,
        configLoader,
        presenter,
        { isTTY: () => true, readAll: async () => '' },
      );
      await cmdTty.execute({ name: 'STRIPE_KEY', siteId: 'site-1' });
      expect(admin.setSec).toHaveBeenCalledWith({ value: 'secret-from-prompt' });
      expect(presenter.presentSaved).toHaveBeenCalledWith('secret', 'STRIPE_KEY');

      const cmdStdin = new CommandEnvSet(
        credentialsProvider,
        workspaceConfigRepo,
        resolveTarget,
        configLoader,
        presenter,
        { isTTY: () => false, readAll: async () => 'sk_piped_value\n' },
      );
      await cmdStdin.execute({ name: 'STRIPE_KEY', fromStdin: true, siteId: 'site-1', wait: 30 });
      expect(admin.setSec).toHaveBeenCalledWith({ value: 'sk_piped_value' });
      expect(admin.ready).toHaveBeenCalled();
      expect(presenter.presentApplied).toHaveBeenCalled();
    } finally {
      admin.spy.mockRestore();
    }
  });

  it('refuses undeclared names and respects delete/rotate confirmation defaults', async () => {
    const doc = makeEnvDoc();
    const admin = mockAdmin(doc);
    const presenter = makePresenter();
    try {
      const listCmd = new CommandEnvList(credentialsProvider, workspaceConfigRepo, resolveTarget, configLoader, presenter);
      await listCmd.execute({ siteId: 'site-1' });
      expect(presenter.presentList).toHaveBeenCalledWith(doc, 'site-1');

      const delCmd = new CommandEnvDelete(credentialsProvider, workspaceConfigRepo, resolveTarget, configLoader, presenter);
      await expect(delCmd.execute({ name: 'UNKNOWN_NAME', siteId: 'site-1' })).rejects.toThrow(/not declared/);
      await delCmd.execute({ name: 'API_BASE_URL', siteId: 'site-1' });
      expect(admin.delVar).not.toHaveBeenCalled();
      expect(presenter.presentCancelled).toHaveBeenCalledWith('Deletion cancelled.');

      await delCmd.execute({ name: 'API_BASE_URL', siteId: 'site-1', confirm: true });
      expect(admin.delVar).toHaveBeenCalledTimes(1);

      const propCmd = new CommandEnvPropagate(credentialsProvider, workspaceConfigRepo, resolveTarget, configLoader, presenter);
      await propCmd.execute({ siteId: 'site-1' });
      expect(admin.propagate).toHaveBeenCalledTimes(1);

      const rotCmd = new CommandEnvRotateKey(credentialsProvider, workspaceConfigRepo, resolveTarget, configLoader, presenter);
      await rotCmd.execute({ siteId: 'site-1' });
      expect(admin.rotateKey).not.toHaveBeenCalled();
      await rotCmd.execute({ siteId: 'site-1', confirm: true });
      expect(admin.rotateKey).toHaveBeenCalledTimes(1);
    } finally {
      admin.spy.mockRestore();
    }
  });

  it('checks .gitignore coverage for dev/cloud/.env.local', () => {
    expect(gitignoreEnvLocalWarning('node_modules/\ndist/\n.walde/\n')).toContain('dev/cloud/.env.local');
    expect(gitignoreEnvLocalWarning('node_modules/\ndev/cloud/.env.local\n')).toBeNull();
    expect(gitignoreEnvLocalWarning('.env.local\n')).toBeNull();
  });
});
