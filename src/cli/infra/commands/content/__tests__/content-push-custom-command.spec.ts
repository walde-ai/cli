import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Command } from 'commander';
import { MakeWaldeAdmin, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, ProjectWorkspaceConfig, Result, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';

import { createContentCommand, ContentCommandGroupDependencies } from '@/cli/infra/commands/content';
import type { ContentPushCustomDependencies } from '@/cli/infra/commands/content/push-custom';
import { Config } from '@/cli/domain/entities/Config';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IProjectRepository } from '@/cli/domain/ports/out/project-repository';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';
import { UserError } from '@/cli/domain/exceptions';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/**
 * The commander wiring of `walde content push-custom <file>`: the positional
 * file, the required `--locale` validated against the SDK catalogue before
 * any network call, the `--site-id` / `--target` resolution, and the
 * `--no-cache-invalidation` flag.
 */

const { findWorkspace } = vi.hoisted(() => ({ findWorkspace: vi.fn() }));

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
  FileWorkspaceConfigRepo: class {
    findWorkspace = findWorkspace;
  },
}));

const PROJECT_ID = 'proj-1';
const PROD_SITE_ID = 'site-prod';

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

let tempDir: string;

function writeDocument(): string {
  const file = path.join(tempDir, 'catalogo.json');
  fs.writeFileSync(file, JSON.stringify({
    formatId: 'e27jr5keuf6eiwzxxe3hy',
    key: 'catalogo/vb-electric/listino-1-2026',
    name: 'Listino 1/2026',
    fields: { title: 'Listino 1/2026' },
  }));
  return file;
}

function makeGroup() {
  const setCustomContent = vi.fn(() => ({ resolve: async () => ok({ id: 'content-1', key: 'catalogo/vb-electric/listino-1-2026' }) }));
  const site = vi.fn(() => ({ setCustomContent, invalidateCache: () => ({ resolve: async () => ok({ invalidationId: 'invalidation-1' }) }) }));
  vi.mocked(MakeWaldeAdmin).mockReturnValue({ site } as unknown as WaldeAdmin);
  const getProject = vi.fn<IProjectRepository['get']>();
  getProject.mockResolvedValue({ id: PROJECT_ID, name: 'Acme', state: 'ACTIVE', repositoryUrl: '', stages: [{ name: 'prod', siteId: PROD_SITE_ID }] });
  const presenter = {
    showPublishingLocale: vi.fn(),
    showPublished: vi.fn(),
    showError: vi.fn(),
    showWarning: vi.fn(),
  };
  const nothing = {} as never;
  const deps: ContentCommandGroupDependencies = {
    list: nothing,
    push: nothing,
    publish: nothing,
    delete: nothing,
    restore: nothing,
    pushCustom: {
      credentialsProvider: {} as CredentialsProvider,
      configLoader: { execute: async () => new Config(SETTINGS) } as unknown as ILoadConfig,
      presenter: presenter as unknown as IContentPresenter,
      projectRepository: { get: getProject } as unknown as IProjectRepository,
    } satisfies ContentPushCustomDependencies,
  };
  return { group: createContentCommand(deps), setCustomContent, presenter, getProject };
}

/** Parses like the sibling command specs: commander errors throw instead of exiting. */
async function parseGroup(group: Command, args: string[]): Promise<void> {
  group.exitOverride();
  for (const command of group.commands) {
    command.exitOverride();
  }
  await group.parseAsync(args, { from: 'user' });
}

async function rejectionOf(promise: Promise<void>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the command to reject, but it resolved');
    },
    (error: unknown) => error
  );
}

describe('walde content push-custom command wiring', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    findWorkspace.mockReset();
    findWorkspace.mockResolvedValue({ projectId: PROJECT_ID } as ProjectWorkspaceConfig);
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-push-custom-command-'));
  });

  it('takes a positional file and a required --locale, publishing through the workspace prod stage', async () => {
    const { group, setCustomContent, presenter } = makeGroup();

    await parseGroup(group, ['push-custom', writeDocument(), '--locale', 'it-it']);

    expect(presenter.showPublishingLocale).toHaveBeenCalledWith('it-it', 'flag');
    expect(setCustomContent).toHaveBeenCalledWith(expect.objectContaining({ formatId: 'e27jr5keuf6eiwzxxe3hy', locale: 'it-it' }));
    expect(presenter.showPublished).toHaveBeenCalledWith('content-1', 'catalogo/vb-electric/listino-1-2026');
  });

  it('refuses a code outside the catalogue before any network call, as publish does', async () => {
    const { group, setCustomContent } = makeGroup();

    const error = await rejectionOf(parseGroup(group, ['push-custom', writeDocument(), '--locale', 'xx-xx']));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/--locale must be one of the supported locale codes/);
    expect((error as Error).message).toContain('xx-xx');
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
    expect(findWorkspace).not.toHaveBeenCalled();
    expect(setCustomContent).not.toHaveBeenCalled();
  });

  it('requires --locale: commander refuses the parse before any handler runs', async () => {
    const { group } = makeGroup();

    const error = await rejectionOf(parseGroup(group, ['push-custom', writeDocument()]));

    expect(error).toMatchObject({ code: 'commander.missingMandatoryOptionValue' });
    expect((error as Error).message).toMatch(/--locale/);
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
  });

  it('accepts --site-id and --no-cache-invalidation', async () => {
    const { group, setCustomContent } = makeGroup();

    await parseGroup(group, ['push-custom', writeDocument(), '--locale', 'it-it', '--site-id', 'site-explicit', '--no-cache-invalidation']);

    expect(findWorkspace).not.toHaveBeenCalled();
    expect(setCustomContent).toHaveBeenCalledTimes(1);
  });
});
