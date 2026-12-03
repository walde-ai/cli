import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MakeWaldeAdmin, ok, err } from '@walde.ai/sdk';
import type {
  CredentialsProvider,
  ProjectWorkspaceConfig,
  Result,
  S3ClientFactory,
  WaldeAdmin,
  WaldeAdminConfigData,
  WorkspaceConfigRepo,
} from '@walde.ai/sdk';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';

import { CommandContentPushCustom } from '@/cli/domain/interactors/command-content-push-custom';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IProjectRepository } from '@/cli/domain/ports/out/project-repository';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';

/**
 * `walde content push-custom <file>`: publishes a custom-format post with
 * typed field values from a JSON file through the SDK's `setCustomContent`,
 * following `walde content publish` step by step — the workspace lookup, the
 * stage resolution, the `Publishing locale:` line, the identity line, and the
 * cache invalidation with its warning. The file is validated before any
 * network call, the native format is refused, and a server rejection is the
 * server's message.
 */

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const PROJECT_ID = 'proj-1';
const PROD_SITE_ID = 'site-prod';
const STAGING_SITE_ID = 'site-staging';
const FORMAT_ID = 'e27jr5keuf6eiwzxxe3hy';

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

type InvalidationOutcome = Result<{ invalidationId: string }, Error>;
type CustomContentParams = { formatId: string; key: string; name: string; locale: string; fields: Record<string, unknown> };

const VALID_DOCUMENT = {
  formatId: FORMAT_ID,
  key: 'catalogo/vb-electric/listino-1-2026',
  name: 'Listino 1/2026',
  fields: { brand: '1fwsl7uqtdo8wukfvwfyh', title: 'Listino 1/2026', order: 2 },
};

let tempDir: string;

function writeDocument(document: unknown): string {
  const file = path.join(tempDir, `catalogo-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(file, typeof document === 'string' ? document : JSON.stringify(document));
  return file;
}

function makeHarness(publishOutcome: 'ok' | 'rejected' | 'throws' = 'ok') {
  const setCustomContent = vi.fn<(params: CustomContentParams) => { resolve: () => Promise<Result<{ id: string; key: string }, Error>> }>();
  setCustomContent.mockImplementation((params) => ({
    resolve: async () => {
      if (publishOutcome === 'rejected') {
        return err(new Error("Reference 'brand' points at content 'vb-electric', which does not exist"));
      }
      if (publishOutcome === 'throws') {
        throw new Error('boom');
      }
      return ok({ id: '0jxfjz4zljxzqfdl4wtt8', key: params.key });
    },
  }));
  const resolveInvalidation = vi.fn<() => Promise<InvalidationOutcome>>();
  resolveInvalidation.mockResolvedValue(ok({ invalidationId: 'invalidation-1' }));
  const site = vi.fn(() => ({ setCustomContent, invalidateCache: () => ({ resolve: resolveInvalidation }) }));
  const showPublishingLocale = vi.fn<(locale: string, source: string) => void>();
  const showPublished = vi.fn<(contentId: string, key: string) => void>();
  const showError = vi.fn<(message: string) => void>();
  const showWarning = vi.fn<(message: string) => void>();
  const findWorkspace = vi.fn<WorkspaceConfigRepo['findWorkspace']>();
  findWorkspace.mockResolvedValue({ projectId: PROJECT_ID } as ProjectWorkspaceConfig);
  const getProject = vi.fn<IProjectRepository['get']>();
  getProject.mockResolvedValue({
    id: PROJECT_ID,
    name: 'Acme',
    state: 'ACTIVE',
    repositoryUrl: '',
    stages: [
      { name: 'prod', siteId: PROD_SITE_ID },
      { name: 'staging', siteId: STAGING_SITE_ID },
    ],
  });
  const loadConfig = vi.fn<ILoadConfig['execute']>();
  loadConfig.mockResolvedValue(new Config(SETTINGS));

  vi.mocked(MakeWaldeAdmin).mockReturnValue({ site } as unknown as WaldeAdmin);

  const command = new CommandContentPushCustom(
    {} as CredentialsProvider,
    { showPublishingLocale, showPublished, showError, showWarning } as unknown as IContentPresenter,
    { findWorkspace } as unknown as WorkspaceConfigRepo,
    new ResolveTarget({ get: getProject } as unknown as IProjectRepository),
    { execute: loadConfig } as unknown as ILoadConfig
  );

  return { command, site, setCustomContent, resolveInvalidation, showPublishingLocale, showPublished, showError, showWarning, findWorkspace, getProject, loadConfig };
}

async function rejectionOf(promise: Promise<void>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the command to reject, but it resolved');
    },
    (error: unknown) => error
  );
}

describe('CommandContentPushCustom', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-push-custom-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('rejects an unreadable file before touching the workspace or the SDK', async () => {
    const harness = makeHarness();

    const error = await rejectionOf(harness.command.execute({ filePath: path.join(tempDir, 'missing.json'), locale: 'it-it' }));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/missing\.json/);
    expect(harness.findWorkspace).not.toHaveBeenCalled();
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
    expect(harness.setCustomContent).not.toHaveBeenCalled();
  });

  it('rejects a file that is not a JSON object, naming the file, before any network call', async () => {
    const harness = makeHarness();
    const file = writeDocument('[1, 2]');

    const error = await rejectionOf(harness.command.execute({ filePath: file, locale: 'it-it' }));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/object/);
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
  });

  it('rejects a missing or mistyped member, naming the member', async () => {
    const harness = makeHarness();
    const cases: Array<[Record<string, unknown>, RegExp]> = [
      [{ ...VALID_DOCUMENT, formatId: '' }, /formatId/],
      [{ ...VALID_DOCUMENT, formatId: 42 }, /formatId/],
      [{ ...VALID_DOCUMENT, key: undefined }, /key/],
      [{ ...VALID_DOCUMENT, key: '   ' }, /key/],
      [{ ...VALID_DOCUMENT, name: 42 }, /name/],
      [{ ...VALID_DOCUMENT, fields: [] }, /fields/],
      [{ ...VALID_DOCUMENT, fields: { brand: { nested: true } } }, /brand/],
      [{ ...VALID_DOCUMENT, fields: { tags: ['a', 42] } }, /tags/],
      [{ ...VALID_DOCUMENT, fields: 'nope' }, /fields/],
    ];

    for (const [document, expected] of cases) {
      const file = writeDocument(document);
      const error = await rejectionOf(harness.command.execute({ filePath: file, locale: 'it-it' }));
      expect(error).toBeInstanceOf(UserError);
      expect((error as Error).message).toMatch(expected);
    }
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
  });

  it('refuses the native format id with a user error pointing at content push and content publish', async () => {
    const harness = makeHarness();
    const file = writeDocument({ ...VALID_DOCUMENT, formatId: 'native:post:v01' });

    const error = await rejectionOf(harness.command.execute({ filePath: file, locale: 'it-it' }));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/content push/);
    expect((error as Error).message).toMatch(/content publish/);
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
  });

  it('publishes on the workspace project\'s prod stage, announcing the locale and the identity, then invalidating the cache', async () => {
    const harness = makeHarness();
    const file = writeDocument(VALID_DOCUMENT);

    await harness.command.execute({ filePath: file, locale: 'it-it' });

    expect(harness.loadConfig).toHaveBeenCalledTimes(1);
    expect(vi.mocked(MakeWaldeAdmin)).toHaveBeenCalledWith(expect.objectContaining({ endpoint: SETTINGS.endpoint }));
    expect(harness.showPublishingLocale).toHaveBeenCalledWith('it-it', 'flag');
    expect(harness.setCustomContent).toHaveBeenCalledTimes(1);
    expect(harness.setCustomContent).toHaveBeenCalledWith({
      formatId: FORMAT_ID,
      key: 'catalogo/vb-electric/listino-1-2026',
      name: 'Listino 1/2026',
      locale: 'it-it',
      fields: { brand: '1fwsl7uqtdo8wukfvwfyh', title: 'Listino 1/2026', order: 2 },
    });
    expect(harness.showPublished).toHaveBeenCalledWith('0jxfjz4zljxzqfdl4wtt8', 'catalogo/vb-electric/listino-1-2026');
    expect(harness.resolveInvalidation).toHaveBeenCalledTimes(1);
    expect(harness.showError).not.toHaveBeenCalled();
  });

  it('--site-id skips the workspace lookup and --target resolves the named stage; --no-cache-invalidation skips the invalidation', async () => {
    const harness = makeHarness();
    const file = writeDocument(VALID_DOCUMENT);

    await harness.command.execute({ filePath: file, locale: 'it-it', siteId: ' site-explicit ', noCacheInvalidation: true });

    expect(harness.findWorkspace).not.toHaveBeenCalled();
    expect(vi.mocked(MakeWaldeAdmin)).toHaveBeenCalled();
    expect(harness.resolveInvalidation).not.toHaveBeenCalled();
  });

  it('without a workspace and without --site-id it fails as the sibling commands do', async () => {
    const harness = makeHarness();
    harness.findWorkspace.mockResolvedValue(null);
    const file = writeDocument(VALID_DOCUMENT);

    const error = await rejectionOf(harness.command.execute({ filePath: file, locale: 'it-it' }));

    expect(error).toBeInstanceOf(UserError);
    expect((error as Error).message).toMatch(/--site-id/);
    expect(vi.mocked(MakeWaldeAdmin)).not.toHaveBeenCalled();
  });

  it('surfaces a server rejection verbatim through showError, with nothing invalidated', async () => {
    const harness = makeHarness('rejected');
    const file = writeDocument(VALID_DOCUMENT);

    await harness.command.execute({ filePath: file, locale: 'it-it' });

    expect(harness.showError).toHaveBeenCalledWith("Reference 'brand' points at content 'vb-electric', which does not exist");
    expect(harness.showPublished).not.toHaveBeenCalled();
    expect(harness.resolveInvalidation).not.toHaveBeenCalled();
  });

  it('lets a thrown SDK error reach the shared error handler', async () => {
    const harness = makeHarness('throws');
    const file = writeDocument(VALID_DOCUMENT);

    const error = await rejectionOf(harness.command.execute({ filePath: file, locale: 'it-it' }));

    expect((error as Error).message).toBe('boom');
    expect(harness.resolveInvalidation).not.toHaveBeenCalled();
  });

  it('warns, without failing, when the cache invalidation fails', async () => {
    const harness = makeHarness();
    harness.resolveInvalidation.mockResolvedValue(err(new Error('CloudFront refused')));
    const file = writeDocument(VALID_DOCUMENT);

    await harness.command.execute({ filePath: file, locale: 'it-it' });

    expect(harness.showPublished).toHaveBeenCalledTimes(1);
    expect(harness.showWarning).toHaveBeenCalledWith('Cache invalidation failed: CloudFront refused');
  });
});
