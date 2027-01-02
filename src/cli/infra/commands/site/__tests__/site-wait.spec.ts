import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';

import { getCurrentStage, withCommonOptions } from '@/cli/infra/commands/common-options';
import { createProgram } from '@/cli/infra/commands/index';
import { CredentialsRepoFactory } from '@/cli/infra/factories/credentials-repo-factory';
import { ProductionDependencyFactory } from '@/cli/infra/factories/production-dependency-factory';

/**
 * How `walde site create --wait` and `walde site delete --wait` end (#2613),
 * over the SDK and a platform on localhost: a setup that failed is told apart
 * from a wait that is over, and both name the site and what to do next.
 */

const SITE = 'f3l28mzjgir93hs641qp0';

type Answer = string | { readonly refusal: string };

describe('the end of a wait for a site', { timeout: 30_000 }, () => {
  const original = { home: process.env.HOME, cwd: process.cwd(), exitCode: process.exitCode };
  let root: string;
  let server: Server;
  let stdout: string[];
  let stderr: string[];
  let requests: string[];
  /** What the platform answers to each read of the site; the last answer stays. */
  let reads: Answer[];

  beforeEach(async () => {
    requests = [];
    server = createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`);
      const site = (state: string) => ({ id: SITE, name: 'borvano', state, region: 'eu-central-1', url: null });
      const answer: Answer =
        request.url === '/v1/sites' && request.method === 'POST' ? 'UPDATE_REQUESTED'
        : request.method === 'POST' ? 'DELETE_REQUESTED'
        : request.url === '/v1/sites' ? 'UPDATED'
        : reads.length > 1 ? reads.shift()! : reads[0];
      const refused = typeof answer === 'object';
      response.writeHead(refused ? 403 : 200, { 'content-type': 'application/json' });
      const payload = refused ? {} : request.url === '/v1/sites' && request.method === 'GET' ? { sites: [site(answer)] } : site(answer);
      response.end(JSON.stringify({ payload, metadata: refused ? { error: answer.refusal } : {} }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'walde-site-wait-')));
    const settings = path.join(root, '.walde');
    fs.mkdirSync(settings);
    const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const token = `e30.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`;
    for (const stage of ['', '.beta']) {
      fs.writeFileSync(path.join(settings, `walde${stage}.json`), JSON.stringify({ endpoint }));
      fs.writeFileSync(path.join(settings, `credentials${stage}.json`), JSON.stringify({ accessToken: token, refreshToken: 'r', idToken: token }));
    }
    process.env.HOME = root;
    process.chdir(root);
    process.exitCode = undefined;
    stdout = [];
    stderr = [];
    vi.spyOn(console, 'log').mockImplementation((...words: unknown[]) => void stdout.push(words.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...words: unknown[]) => void stderr.push(words.join(' ')));
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    process.chdir(original.cwd);
    process.exitCode = original.exitCode;
    if (original.home === undefined) {
      delete process.env.HOME;
    } else {
      process.env.HOME = original.home;
    }
    fs.rmSync(root, { recursive: true, force: true });
    await new Promise((resolve) => server.close(resolve));
  });

  async function walde(...words: string[]): Promise<void> {
    const program = withCommonOptions(createProgram(new ProductionDependencyFactory(new CredentialsRepoFactory(getCurrentStage))));
    await program.parseAsync(['--stage', 'beta', ...words], { from: 'user' });
  }

  describe('walde site create', () => {
    const create = async (wait = '0.01'): Promise<void> => await walde('site', 'create', 'borvano', '--region', 'eu-central-1', '--wait', wait);

    it('says after the time that the setup goes on, with the id and the command that shows the state', async () => {
      reads = ['UPDATE_REQUESTED'];
      await create();
      expect(stderr).toEqual([
        `The time given with --wait is over, and the site ${SITE} is still being set up. The setup goes on.`,
        'See its state with: walde site list --stage beta',
      ]);
      expect(stdout).toEqual([]);
      expect(process.exitCode).toBe(1);
    });

    it('says that the setup failed, that the site exists, and what to do with it', async () => {
      reads = ['ERROR'];
      await create('600');
      expect(stderr).toEqual([
        `✗ The setup of the site ${SITE} failed. The site exists, but it is not ready for use.`,
        `Contact Walde support with this id, or delete the site: walde site delete --id ${SITE} --stage beta`,
      ]);
      expect(stdout).toEqual([]);
      expect(process.exitCode).toBe(1);
    });

    it('reports a failure that comes right after the time', async () => {
      reads = ['UPDATE_REQUESTED', 'ERROR'];
      await create();
      expect(stderr[0]).toContain(`The setup of the site ${SITE} failed.`);
    });

    it('reports a site that is ready right after the time as created', async () => {
      reads = ['UPDATE_REQUESTED', 'UPDATED'];
      await create();
      expect(stdout[0]).toContain('Site created successfully');
      expect(stdout.join('\n')).toContain(SITE);
      expect(stderr).toEqual([]);
      expect(process.exitCode).toBeUndefined();
    });

    it.each([
      ['during the wait', ['UPDATE_REQUESTED', 'DELETE_REQUESTED', 'DELETED'], '600'],
      ['right after the time', ['UPDATE_REQUESTED', 'DELETED'], '0.01'],
    ])('says that the site was deleted meanwhile, %s', async (_when, states, wait) => {
      reads = [...states];
      await create(wait);
      expect(stderr).toEqual([`✗ The site ${SITE} was deleted while this command waited for it.`]);
      expect(stdout).toEqual([]);
      expect(process.exitCode).toBe(1);
    });

    it('does not say that the setup goes on while the site is being deleted', async () => {
      reads = ['DELETE_REQUESTED'];
      await create();
      expect(stderr).toEqual([
        `The time given with --wait is over, and the site ${SITE} is still being deleted. The deletion goes on.`,
        'The list of sites names it until it is gone: walde site list --stage beta',
      ]);
      expect(stdout).toEqual([]);
      expect(process.exitCode).toBe(1);
    });

    it('claims no state that it could not read', async () => {
      reads = [{ refusal: 'You may not read this site.' }];
      await create();
      expect(stderr).toEqual([
        expect.stringMatching(new RegExp(`^The wait for the site ${SITE} ended, and its state could not be read: .*You may not read this site\\.`)),
        'The site exists. See its state with: walde site list --stage beta',
      ]);
      expect(process.exitCode).toBe(1);
    });

    it('never advises to run the command again, which would make a second site', async () => {
      for (const state of ['UPDATE_REQUESTED', 'ERROR']) {
        reads = [state];
        await create();
      }
      expect(stderr.join('\n')).not.toMatch(/again|later|site create/);
      expect(requests.filter((request) => request === 'POST /v1/sites')).toHaveLength(2);
    });
  });

  describe('walde site delete', () => {
    const remove = async (): Promise<void> => await walde('site', 'delete', '--id', SITE, '--confirm', '--wait', '0.01');

    it('says after the time that the deletion goes on, with the id and the command that shows it', async () => {
      reads = ['UPDATED', 'DELETE_REQUESTED'];
      await remove();
      expect(stderr).toEqual([
        `The time given with --wait is over, and the site ${SITE} is still being deleted. The deletion goes on.`,
        'The list of sites names it until it is gone: walde site list --stage beta',
      ]);
      expect(stdout).toEqual([]);
      expect(process.exitCode).toBe(1);
    });

    it('says that the deletion failed, and how to ask for it again', async () => {
      reads = ['UPDATED', 'ERROR'];
      await remove();
      expect(stderr).toEqual([
        `✗ The deletion of the site ${SITE} failed. The site still exists, but parts of it may be gone.`,
        `Delete it again with: walde site delete --id ${SITE} --stage beta`,
        'If that fails too, contact Walde support with this id.',
      ]);
      expect(process.exitCode).toBe(1);
    });

    it('reports a site that is gone right after the time as deleted', async () => {
      reads = ['UPDATED', 'DELETE_REQUESTED', 'DELETED'];
      await remove();
      expect(stdout).toEqual([expect.stringContaining('Site deleted')]);
      expect(stderr).toEqual([]);
      expect(process.exitCode).toBeUndefined();
    });
  });
});
