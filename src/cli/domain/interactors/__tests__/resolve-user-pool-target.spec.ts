import { describe, expect, it, vi } from 'vitest';
import { ok, type SiteUserPool } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveUserPoolTarget } from '../resolve-user-pool-target';

function makePool(name: string, isDefault: boolean): SiteUserPool {
  return {
    name,
    default: isDefault,
    selfSignUp: false,
    groups: [],
    attributes: [],
    passwordPolicy: {
      minimumLength: 8,
      requireUppercase: true,
      requireLowercase: true,
      requireNumbers: true,
      requireSymbols: false,
    },
    mfa: 'off',
    terminationProtection: true,
  };
}

function makeResolver(overrides?: {
  localPools?: readonly SiteUserPool[];
  deployedPools?: readonly SiteUserPool[];
  workspaceRoot?: string | null;
}) {
  const waldeStub = {
    site: vi.fn(() => ({
      userPools: vi.fn(() => ({
        resolve: vi.fn(async () => ok(overrides?.deployedPools ?? [makePool('users', true)])),
      })),
    })),
  };

  const resolver = new ResolveUserPoolTarget({
    credentialsProvider: {} as never,
    workspaceConfigRepo: {
      findWorkspace: vi.fn(async () => ({ projectId: 'proj-1' })),
    } as never,
    resolveTarget: {
      execute: vi.fn(async ({ siteIdOption }: { siteIdOption?: string }) => ({
        siteId: siteIdOption ?? 'site-prod',
      })),
    } as never,
    configLoader: {
      execute: vi.fn(async () => ({
        settings: { endpoint: 'http://localhost', clientId: 'c', region: 'eu-central-1' },
        s3ClientFactory: {},
      })),
    } as never,
    findWorkspaceRoot: vi.fn(async () =>
      overrides && 'workspaceRoot' in overrides ? (overrides.workspaceRoot ?? null) : '/workspace',
    ),
    listLocalPools: vi.fn(async () => overrides?.localPools ?? [makePool('users', true)]),
    createAdminClient: vi.fn(() => waldeStub as never),
  });

  return { resolver, waldeStub };
}

describe('ResolveUserPoolTarget', () => {
  it('refuses combining --local with --target or --site-id', async () => {
    const { resolver } = makeResolver();
    await expect(resolver.execute({ local: true, target: 'staging' })).rejects.toThrow(UserError);
    await expect(resolver.execute({ local: true, siteId: 'site-1' })).rejects.toThrow(UserError);
  });

  it('resolves --local with explicit --pool or workspace default pool without login', async () => {
    const { resolver } = makeResolver({
      localPools: [makePool('customers', false), makePool('staff', true)],
    });

    const explicit = await resolver.execute({ local: true, pool: 'customers' });
    expect(explicit).toEqual({ mode: 'local', workspaceRoot: '/workspace', poolName: 'customers' });

    const defaulted = await resolver.execute({ local: true });
    expect(defaulted).toEqual({ mode: 'local', workspaceRoot: '/workspace', poolName: 'staff' });
  });

  it('refuses --local when workspace has no pools, naming create and push', async () => {
    const { resolver } = makeResolver({ localPools: [] });
    await expect(resolver.execute({ local: true })).rejects.toThrow(
      /walde user-pool create.*walde push/,
    );
  });

  it('resolves deployed site with explicit --pool or site default pool, and refuses empty site pools', async () => {
    const { resolver } = makeResolver({
      deployedPools: [makePool('users', true), makePool('staff', false)],
    });

    const defaulted = await resolver.execute({ local: false, siteId: 'site-99' });
    expect(defaulted.mode).toBe('deployed');
    if (defaulted.mode === 'deployed') {
      expect(defaulted.siteId).toBe('site-99');
      expect(defaulted.poolName).toBe('users');
    }

    const explicit = await resolver.execute({ local: false, siteId: 'site-99', pool: 'staff' });
    expect(explicit.mode).toBe('deployed');
    if (explicit.mode === 'deployed') {
      expect(explicit.poolName).toBe('staff');
    }

    const empty = makeResolver({ deployedPools: [] });
    await expect(empty.resolver.execute({ local: false, siteId: 'site-99' })).rejects.toThrow(
      /walde user-pool create.*walde push/,
    );
  });
});
