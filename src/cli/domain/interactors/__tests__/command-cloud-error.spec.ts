import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MakeWaldeAdmin,
  err,
  none,
  ok,
  some,
  type CredentialsProvider,
  type S3ClientFactory,
  type SiteTaskError,
  type WaldeAdmin,
  type WaldeAdminConfigData,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { CommandCloudError } from '@/cli/domain/interactors/command-cloud-error';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { ICloudErrorPresenter } from '@/cli/domain/ports/presenters/i-cloud-error-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

const RECORD: SiteTaskError = {
  siteId: 'site-1',
  errorId: 'Bx7c1hzGliAEJ0Q=',
  taskName: 'checkout-api',
  taskKind: 'api',
  outcome: 'failed',
  occurredAt: '2026-12-16T11:59:59.000Z',
  errorName: 'Error',
  errorMessage: 'boom',
  errorStack: 'Error: boom',
  reason: '',
  durationMs: 214,
};

function makePresenter(): ICloudErrorPresenter {
  return { presentTaskError: vi.fn(), presentNotFound: vi.fn(), presentError: vi.fn() };
}

function makeCommand(presenter: ICloudErrorPresenter, workspace: unknown = null) {
  const workspaceConfigRepo = { findWorkspace: vi.fn(async () => workspace) } as unknown as WorkspaceConfigRepo;
  const resolveTarget = { execute: vi.fn(async (input: { siteIdOption?: string }) => ({ siteId: input.siteIdOption ?? 'site-ws', source: 'site-id' as const })) } as unknown as ResolveTarget;
  const configLoader: ILoadConfig = { execute: vi.fn(async () => new Config(SETTINGS)) };
  return {
    resolveTarget,
    command: new CommandCloudError({} as CredentialsProvider, presenter, workspaceConfigRepo, resolveTarget, configLoader),
  };
}

function adminAnswering(answer: () => unknown, find = vi.fn()): WaldeAdmin {
  return {
    site: ({ id }: { id: string }) => ({
      taskErrors: () => ({
        find: (params: { errorId: string }) => {
          find(id, params.errorId);
          return { resolve: async () => answer() };
        },
      }),
    }),
  } as unknown as WaldeAdmin;
}

describe('CommandCloudError', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
  });

  it('looks the id up on the resolved site and presents the record', async () => {
    const presenter = makePresenter();
    const find = vi.fn();
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminAnswering(() => ok(some(RECORD)), find));

    await makeCommand(presenter).command.execute({ errorId: RECORD.errorId, siteId: 'site-1', json: true });

    expect(find).toHaveBeenCalledWith('site-1', RECORD.errorId);
    expect(presenter.presentTaskError).toHaveBeenCalledWith(RECORD, { json: true });
  });

  it('presents a miss with the site, the id, and the thirty-day window', async () => {
    const presenter = makePresenter();
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminAnswering(() => ok(none())));

    await makeCommand(presenter).command.execute({ errorId: 'Kq2Vn7xLpQ0Ta1M=', siteId: 'site-1' });

    expect(presenter.presentNotFound).toHaveBeenCalledWith({ siteId: 'site-1', errorId: 'Kq2Vn7xLpQ0Ta1M=', lookbackDays: 30 });
    expect(presenter.presentTaskError).not.toHaveBeenCalled();
  });

  it("presents every other refusal with the API's message", async () => {
    const presenter = makePresenter();
    vi.mocked(MakeWaldeAdmin).mockReturnValue(adminAnswering(() => err("site/not-found: Site 'site-x' not found")));

    await makeCommand(presenter).command.execute({ errorId: 'abc', siteId: 'site-x' });

    expect(presenter.presentError).toHaveBeenCalledWith("site/not-found: Site 'site-x' not found");
  });

  it('refuses an invalid id before resolving the site or sending any request', async () => {
    const presenter = makePresenter();
    const { command, resolveTarget } = makeCommand(presenter);

    await expect(command.execute({ errorId: 'has space', siteId: 'site-1' })).rejects.toThrow(
      new UserError('errorId must be 1 to 128 characters of letters, digits, and + / = _ . : -'),
    );
    expect(resolveTarget.execute).not.toHaveBeenCalled();
    expect(MakeWaldeAdmin).not.toHaveBeenCalled();
  });

  it('refuses outside a workspace without --site-id', async () => {
    const presenter = makePresenter();

    await expect(makeCommand(presenter).command.execute({ errorId: 'abc' })).rejects.toThrow(
      'No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.',
    );
    expect(MakeWaldeAdmin).not.toHaveBeenCalled();
  });
});
