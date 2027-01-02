import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Credentials } from '@walde.ai/sdk';
import type { CredentialsProvider, ProjectWorkspaceConfig, S3ClientFactory, WaldeAdminConfigData } from '@walde.ai/sdk';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { Config } from '@/cli/domain/entities/Config';
import { CommandAssetPushAll } from '@/cli/domain/interactors/command-asset-push-all';
import { CommandPush } from '@/cli/domain/interactors/command-push';
import { CommandUiPush } from '@/cli/domain/interactors/command-ui-push';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { PushOutcome } from '@/cli/domain/ports/out/push-outcome-writer';
import { AssetPresenterV1 } from '@/cli/infra/presenters/asset-presenter-v1';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';
import { PushPresenterV1 } from '@/cli/infra/presenters/push-presenter-v1';
import { UiPresenterV1 } from '@/cli/infra/presenters/ui-presenter-v1';

/**
 * A push that lost files fails and names them (#2300). The commands run over
 * the real SDK; only the API's answers and the bucket are fake.
 */
const REFUSED = 'app.js';

let folder: string;
let output: string[];
let requests: string[];
let puts: string[];
let originalExitCode: typeof process.exitCode;

const spinner = { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
const progress = { start: vi.fn(), update: vi.fn(), stop: vi.fn() };
const resolveTarget = { execute: async () => ({ siteId: 'site-1' }) } as never;
/** An id token that has not expired, so that the SDK does not refresh it. */
const ID_TOKEN = ['{}', JSON.stringify({ exp: 4_102_444_800 }), ''].map((part) => Buffer.from(part).toString('base64url')).join('.');
const credentialsProvider: CredentialsProvider = {
  retrieve: async () => new Credentials('access', 'refresh', ID_TOKEN),
  save: async () => undefined,
};
const s3ClientFactory = {
  createS3Client: () => ({
    send: async ({ input }: { input: { Key: string } }) => {
      puts.push(input.Key);
      if (input.Key.endsWith(REFUSED)) {
        throw Object.assign(new Error('Access Denied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403, attempts: 1 } });
      }
      return {};
    },
  }),
} as unknown as S3ClientFactory;
const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory,
};
const configLoader = { execute: async () => new Config(SETTINGS, undefined, s3ClientFactory) } as unknown as ILoadConfig;

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-upload-failures-'));
  const dist = path.join(folder, 'dev/ui/dist');
  fs.mkdirSync(dist, { recursive: true });
  for (const name of [REFUSED, 'app.css', 'index.html']) {
    fs.writeFileSync(path.join(dist, name), name);
  }
  output = [];
  requests = [];
  puts = [];
  originalExitCode = process.exitCode;
  process.exitCode = undefined;
  const collect = (...args: unknown[]): void => { output.push(args.map(String).join(' ')); };
  vi.spyOn(console, 'log').mockImplementation(collect);
  vi.spyOn(console, 'error').mockImplementation(collect);
  vi.spyOn(process.stdout, 'write').mockImplementation((text) => { output.push(String(text)); return true; });
  vi.stubGlobal('fetch', async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input));
    requests.push(pathname);
    const body = pathname.includes('invalidat')
      ? { invalidationId: 'inv-1' }
      : {
        accessKeyId: 'a', secretAccessKey: 's', sessionToken: 't', region: 'eu-central-1', bucketName: 'site-1-ui',
        expiration: new Date(Date.now() + 900_000).toISOString(),
      };
    return new Response(JSON.stringify({ payload: body }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});

afterEach(() => {
  process.exitCode = originalExitCode;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fs.rmSync(folder, { recursive: true, force: true });
});

const invalidations = (): string[] => requests.filter((pathname) => pathname.includes('invalidat'));

function pushCommand() {
  const outcomes: PushOutcome[] = [];
  const command = new CommandPush(
    resolveTarget,
    new PushPresenterV1(),
    credentialsProvider,
    configLoader,
    { install: async () => undefined } as never,
    { check: async () => ({ passed: true, output: '' }), watch: vi.fn() } as never,
    { write: async (outcome: PushOutcome) => { outcomes.push(outcome); } },
  );
  const workspaceConfig = {
    projectId: 'proj-1', ui: { workingDirectory: './dev/ui', distFolder: 'dist', buildCommand: null },
  } as unknown as ProjectWorkspaceConfig;
  return { command, outcomes, workspaceConfig };
}

describe('files that the storage refused', () => {
  it('fail walde push at the step ui-push, by name, with the previous page kept', async () => {
    const { command, outcomes, workspaceConfig } = pushCommand();

    await expect(command.execute(workspaceConfig, folder, {})).rejects.toThrow(/app\.js \(Access Denied\)/);

    expect(outcomes).toEqual([{
      state: 'failed', step: 'ui-push', message: expect.stringContaining(REFUSED), uiPublished: false, cloudDeployId: null,
    }]);
    expect(output.join('')).toContain('The site still shows its previous page');
    expect(puts).not.toContain('index.html');
    expect(invalidations()).toEqual([]);
  });

  it('are listed by walde ui push, with what the site shows now', async () => {
    await new CommandUiPush(credentialsProvider, new UiPresenterV1(spinner, progress, DefaultPresenterConfig), {} as never, resolveTarget, configLoader)
      .execute({ path: path.join(folder, 'dev/ui/dist'), siteId: 'site-1' });

    const printed = output.join('\n');
    expect(process.exitCode).toBe(1);
    expect(printed).toContain('✗ Failed uploads:');
    expect(printed).toMatch(/app\.js: .*Access Denied/);
    expect(printed).toMatch(/index\.html: Not sent/);
    expect(printed).toContain('The site still shows its previous page');
    expect(invalidations()).toEqual([]);
  });

  it('are listed by walde asset push --all, which invalidates the cache for the others', async () => {
    await new CommandAssetPushAll(credentialsProvider, new AssetPresenterV1(spinner, progress, {} as never, DefaultPresenterConfig), {} as never, resolveTarget, configLoader)
      .execute({ path: path.join(folder, 'dev/ui/dist'), siteId: 'site-1' });

    const printed = output.join('\n');
    expect(process.exitCode).toBe(1);
    expect(printed).toContain('✗ Failed uploads:');
    expect(printed).toMatch(/app\.js: .*Access Denied/);
    expect(puts).toHaveLength(3);
    expect(invalidations()).toHaveLength(1);
  });
});

describe('what a push leaves out of the built folder', () => {
  const dist = (): string => path.join(folder, 'dev/ui/dist');

  beforeEach(() => {
    fs.rmSync(path.join(dist(), REFUSED));
    fs.writeFileSync(path.join(dist(), '.env'), 'SECRET=1');
  });

  it('is named by walde push', async () => {
    const { command, outcomes, workspaceConfig } = pushCommand();
    await command.execute(workspaceConfig, folder, {});
    expect(outcomes).toEqual([expect.objectContaining({ state: 'completed', uiPublished: true })]);
    expect(output.join('')).toContain('never published: .env');
    expect(puts).toEqual(['app.css', 'index.html']);
  });

  it('is named by walde ui push', async () => {
    await new CommandUiPush(credentialsProvider, new UiPresenterV1(spinner, progress, DefaultPresenterConfig), {} as never, resolveTarget, configLoader)
      .execute({ path: dist(), siteId: 'site-1' });
    expect(process.exitCode).toBeUndefined();
    expect(output.join('\n')).toContain('never published: .env');
  });

  it('leaves nothing to publish: both commands fail', async () => {
    fs.rmSync(path.join(dist(), 'app.css'));
    fs.rmSync(path.join(dist(), 'index.html'));
    const { command, outcomes, workspaceConfig } = pushCommand();
    // Cloud code that would go up first, if the folder were not checked before it.
    fs.mkdirSync(path.join(folder, 'dev/cloud/src/tasks'), { recursive: true });
    await expect(command.execute(workspaceConfig, folder, {})).rejects.toThrow('holds no file to publish');
    expect(outcomes).toEqual([expect.objectContaining({ state: 'failed', uiPublished: false, cloudDeployId: null })]);
    expect(output.join('')).not.toContain('Pushing cloud code');
    expect(requests).toEqual([]);

    await new CommandUiPush(credentialsProvider, new UiPresenterV1(spinner, progress, DefaultPresenterConfig), {} as never, resolveTarget, configLoader)
      .execute({ path: dist(), siteId: 'site-1' });
    expect(process.exitCode).toBe(1);
  });

  describe('is a link', () => {
    let elsewhere: string;

    /** Pushes with each of the two commands from the workspace; answers what each printed and uploaded. */
    async function pushWithBoth(): Promise<Array<{ printed: string; uploaded: string[] }>> {
      const { command, workspaceConfig } = pushCommand();
      await command.execute(workspaceConfig, folder, {});
      const push = { printed: output.join(''), uploaded: puts };
      [output, puts] = [[], []];
      const workspaceRepo = { findWorkspaceWithRoot: async () => ({ config: workspaceConfig, rootPath: folder }) } as never;
      await new CommandUiPush(credentialsProvider, new UiPresenterV1(spinner, progress, DefaultPresenterConfig), workspaceRepo, resolveTarget, configLoader).execute({});
      expect(process.exitCode).toBeUndefined();
      return [push, { printed: output.join(''), uploaded: puts }];
    }

    beforeEach(() => {
      elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-elsewhere-'));
      fs.writeFileSync(path.join(elsewhere, 'notes.txt'), 'SECRET=1');
      fs.writeFileSync(path.join(folder, 'dev/ui/.env'), 'SECRET=1');
      fs.mkdirSync(path.join(folder, 'shared'));
      fs.writeFileSync(path.join(folder, 'shared/logo.svg'), 'logo');
    });

    afterEach(() => {
      fs.rmSync(elsewhere, { recursive: true, force: true });
    });

    it.each([
      ['to ../.env', () => '../.env'],
      ['to .env in the same folder', () => '.env'],
      ['to a file outside the workspace', () => path.join(elsewhere, 'notes.txt')],
    ])('%s, and both commands name it', async (_name, target) => {
      fs.symlinkSync(target(), path.join(dist(), 'config'));
      for (const { printed, uploaded } of await pushWithBoth()) {
        expect(printed).toContain('or out of the workspace, are never published: .env, config');
        expect(uploaded).toEqual(['app.css', 'index.html']);
      }
    });

    it('but not one to an ordinary file of the workspace', async () => {
      fs.symlinkSync('../../../shared/logo.svg', path.join(dist(), 'logo.svg'));
      for (const { printed, uploaded } of await pushWithBoth()) {
        expect(printed).toContain('never published: .env');
        expect(printed).not.toContain('logo.svg,');
        expect(uploaded).toEqual(['app.css', 'logo.svg', 'index.html']);
      }
    });

    it('that leaves the folder, when walde ui push runs without a workspace', async () => {
      fs.symlinkSync('../../../shared/logo.svg', path.join(dist(), 'logo.svg'));
      await new CommandUiPush(credentialsProvider, new UiPresenterV1(spinner, progress, DefaultPresenterConfig), {} as never, resolveTarget, configLoader)
        .execute({ path: dist(), siteId: 'site-1' });
      expect(output.join('')).toContain('or out of the pushed folder, are never published: .env, logo.svg');
      expect(puts).toEqual(['app.css', 'index.html']);
    });

    it('and the folder holds nothing else: both commands fail and name it', async () => {
      for (const name of ['.env', 'app.css', 'index.html']) {
        fs.rmSync(path.join(dist(), name));
      }
      fs.symlinkSync('../.env', path.join(dist(), 'config'));
      const { command, workspaceConfig } = pushCommand();
      await expect(command.execute(workspaceConfig, folder, {})).rejects.toThrow(/holds no file to publish.* Left out: config\./);
      await new CommandUiPush(credentialsProvider, new UiPresenterV1(spinner, progress, DefaultPresenterConfig), {} as never, resolveTarget, configLoader)
        .execute({ path: dist(), siteId: 'site-1' });
      expect(output.join('')).toMatch(/holds no file to publish.* Left out: config\./);
      expect(process.exitCode).toBe(1);
      expect(requests).toEqual([]);
    });
  });

  it('fails for a link that leads nowhere, by its path, before anything is sent', async () => {
    fs.symlinkSync('missing.js', path.join(dist(), 'broken.js'));
    const { command, workspaceConfig } = pushCommand();
    await expect(command.execute(workspaceConfig, folder, {})).rejects.toThrow('broken.js');
    expect(requests).toEqual([]);
  });

  it.each(['package.json', 'walde.json'])('warns that everything becomes public when the folder holds a %s', async (marker) => {
    fs.writeFileSync(path.join(dist(), marker), '{}');
    const { command, workspaceConfig } = pushCommand();
    await command.execute(workspaceConfig, folder, {});
    expect(output.join('')).toContain(`holds ${marker}, so it looks like a source folder`);
    expect(puts).toContain(marker);

    output = [];
    await new CommandUiPush(credentialsProvider, new UiPresenterV1(spinner, progress, DefaultPresenterConfig), {} as never, resolveTarget, configLoader)
      .execute({ path: dist(), siteId: 'site-1' });
    expect(output.join('')).toContain(`holds ${marker}, so it looks like a source folder`);
    expect(process.exitCode).toBeUndefined();
  });

  it('gives no such warning for a built folder', async () => {
    const { command, workspaceConfig } = pushCommand();
    await command.execute(workspaceConfig, folder, {});
    expect(output.join('')).not.toContain('source folder');
  });

  it('fails walde push for an empty folder before anything is sent', async () => {
    fs.rmSync(dist(), { recursive: true });
    fs.mkdirSync(dist());
    const { command, workspaceConfig } = pushCommand();
    await expect(command.execute(workspaceConfig, folder, {})).rejects.toThrow('holds no file to publish');
    expect(requests).toEqual([]);
  });
});
