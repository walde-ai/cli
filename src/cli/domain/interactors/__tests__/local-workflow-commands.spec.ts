import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LocalWorkflowsFuture,
  LocalWorkflowsHttpClient,
  type CredentialsProvider,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { ResolveCaseTarget } from '@/cli/domain/interactors/case/resolve-case-target';
import { ResolveLocalCaseTarget } from '@/cli/domain/interactors/case/resolve-local-case-target';
import { CommandWorkflowAnswer } from '@/cli/domain/interactors/command-workflow-answer';
import { CommandWorkflowSkip } from '@/cli/domain/interactors/command-workflow-skip';
import { CommandWorkflowStart, type CommandWorkflowStartOptions } from '@/cli/domain/interactors/command-workflow-start';
import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { WorkflowPresenterV1 } from '@/cli/infra/presenters/workflow-presenter-v1';

interface Route {
  readonly status: number;
  readonly body: unknown;
}

/** The commands on the cases of `walde dev`, over the client of the SDK and a server that answers from a script. */
describe('The commands on the cases of walde dev', () => {
  let root: string;
  let routes: Record<string, Route | Error>;
  let sent: { readonly path: string; readonly body: unknown }[];
  let time: number;
  let output: string[];
  let errors: string[];

  const done = (payload: unknown): Route => ({ status: 200, body: { payload, metadata: {} } });
  const refused = (status: number, error: string): Route => ({ status, body: { payload: {}, metadata: { error } } });

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'walde-local-commands-')));
    routes = { '/_walde/dev/project': { status: 200, body: { apiVersion: '2026-12-23', root, sdkVersion: '0.11.0', workflows: true } } };
    sent = [];
    time = 0;
    output = [];
    errors = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => { output.push(line); });
    vi.spyOn(console, 'error').mockImplementation((line: string) => { errors.push(line); });
    process.exitCode = undefined;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
    fs.rmSync(root, { recursive: true, force: true });
  });

  function targets(found: string | null = root): ResolveLocalCaseTarget {
    return new ResolveLocalCaseTarget({
      clock: { now: () => time, sleep: async (ms) => { time += ms; } },
      findProjectRoot: async () => found,
      connect: (port) => new LocalWorkflowsFuture(new LocalWorkflowsHttpClient({
        baseUrl: '', port, fetchImpl: async (input, init) => {
          const route = routes[String(input)];
          if (route instanceof Error) {
            throw route;
          }
          if (init?.method === 'POST') {
            sent.push({ path: String(input), body: JSON.parse(String(init.body)) });
          }
          return new Response(JSON.stringify(route.body), { status: route.status, headers: { 'Content-Type': 'application/json' } });
        },
      })),
    });
  }

  const plain = (lines: readonly string[]): string => lines.join('\n').replace(/\u001b\[[0-9;]*m/g, '');

  describe('finding the server', () => {
    it('refuses a site beside --local, and a directory outside a project', async () => {
      await expect(targets().resolve({ local: true, siteId: 'site-1' })).rejects.toThrow('Cannot combine --local with --target or --site-id.');
      await expect(targets().resolve({ local: true, target: 'gamma' })).rejects.toThrow('Cannot combine --local with --target or --site-id.');
      await expect(targets(null).resolve({ local: true })).rejects.toThrow('No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.');
    });

    it('waits five seconds for a server that restarts', async () => {
      const answering = routes['/_walde/dev/project'];
      routes['/_walde/dev/project'] = new TypeError('fetch failed');
      await expect(targets().resolve({ local: true })).rejects.toThrow('walde dev is not running on port 3001. Start it in this project, or pass --port.');
      expect(time).toBe(5_000);

      time = 0;
      const waiting = targets();
      const resolved = waiting.resolve({ local: true, port: 3002 });
      routes['/_walde/dev/project'] = answering;
      await expect(resolved).resolves.toMatchObject({ siteId: null });
    });

    it('refuses the server of another project, an older SDK and one without the engine', async () => {
      routes['/_walde/dev/project'] = { status: 200, body: { root: '/Users/anna/shop', sdkVersion: '0.11.0', workflows: true } };
      await expect(targets().resolve({ local: true })).rejects.toThrow('The dev server on port 3001 serves /Users/anna/shop, not this project. Pass --port.');
      routes['/_walde/dev/project'] = { status: 404, body: { error: 'Not found' } };
      await expect(targets().resolve({ local: true })).rejects.toThrow('The @walde.ai/sdk of this project does not run workflows locally. Update it in dev/cloud.');
      routes['/_walde/dev/project'] = { status: 200, body: { root, sdkVersion: '0.11.0', workflows: false } };
      await expect(targets().resolve({ local: true })).rejects.toThrow('This copy of @walde.ai/sdk has no workflow engine. Install it again in dev/cloud.');
    });

    it('takes the project of --target-path through a symbolic link', async () => {
      const link = `${root}-link`;
      fs.symlinkSync(root, link);
      try {
        await expect(targets(null).resolve({ local: true, targetPath: link })).resolves.toMatchObject({ siteId: null });
      } finally {
        fs.rmSync(link);
      }
    });

    it('keeps the options of walde dev from a deployed site', async () => {
      const site = { resolve: vi.fn(async () => ({}) as never) };
      const both = new ResolveCaseTarget({ site, local: targets() });
      await expect(both.resolve({ port: 3002 })).rejects.toThrow('--port needs --local.');
      await expect(both.resolve({ targetPath: '.' })).rejects.toThrow('--target-path needs --local.');
      await both.resolve({ siteId: 'site-1' });
      expect(site.resolve).toHaveBeenCalledWith({ siteId: 'site-1' });
      await expect(both.resolve({ local: true })).resolves.toMatchObject({ siteId: null });
    });
  });

  describe('skip', () => {
    const skip = (timeout = false): Promise<void> => new CommandWorkflowSkip({ targets: targets(), presenter: new WorkflowPresenterV1() }).execute({ case: '#8', timeout });

    it('says to which time the case was moved', async () => {
      const skippedTo = new Date(2026, 11, 25, 10, 14).toISOString();
      routes['/_walde/dev/cases/8/skip'] = done({ skippedTo, step: 'coolDown' });
      await skip();
      expect(sent).toEqual([{ path: '/_walde/dev/cases/8/skip', body: { apiVersion: '2026-12-23', timeout: false } }]);
      expect(plain(output)).toBe('✓ Skipped to 25 Dec 2026, 10:14 on case #8\n  coolDown has ended its wait.');
    });

    it('prints a refusal and exits with 1', async () => {
      routes['/_walde/dev/cases/8/skip'] = refused(409, 'payment has no time limit.');
      await skip(true);
      routes['/_walde/dev/cases/8/skip'] = refused(404, 'case/not-found: The case does not exist.');
      await skip(true);
      expect(plain(errors)).toBe('✗ payment has no time limit.\n✗ No case #8 in the local cases of this project.');
      expect(process.exitCode).toBe(1);
    });
  });

  describe('answer', () => {
    const answer = (text: string, file: readonly string[] = []): Promise<void> =>
      new CommandWorkflowAnswer({ targets: targets(), presenter: new WorkflowPresenterV1() }).execute({ case: '8', text, file });

    it('sends the text and the files, and says as whom', async () => {
      const photo = path.join(root, 'parcel.png');
      fs.writeFileSync(photo, 'png');
      routes['/_walde/dev/cases/8/answer'] = done({ step: 'approve', person: 'anna@example.com' });
      await answer('Approve', [photo]);
      expect(sent).toEqual([{
        path: '/_walde/dev/cases/8/answer',
        body: { apiVersion: '2026-12-23', text: 'Approve', files: [{ name: 'parcel.png', contentType: 'image/png', base64: Buffer.from('png').toString('base64') }] },
      }]);
      expect(plain(output)).toBe('✓ Answered approve on case #8 as anna@example.com');
    });

    it('refuses an empty answer, too many files and a file that it cannot read, before any request', async () => {
      await expect(answer(' ')).rejects.toThrow('An answer needs a text or a --file.');
      await expect(answer('', Array.from({ length: 11 }, () => 'a.png'))).rejects.toThrow('An answer can have 10 files.');
      await expect(answer('', ['a.unknown'])).rejects.toThrow("Cannot tell the content type of 'a.unknown'.");
      await expect(answer('', [path.join(root, 'gone.png')])).rejects.toThrow(/^Cannot read '.*gone\.png': /);
      expect(sent).toEqual([]);
    });

    it('prints the choices when the text fits none', async () => {
      routes['/_walde/dev/cases/8/answer'] = refused(400, 'Choose one of: Approve, Refuse.');
      await answer('Maybe');
      expect(plain(errors)).toBe('✗ Choose one of: Approve, Refuse.');
    });
  });

  describe('start', () => {
    const STARTED = { executionId: 'run-1', repeated: false, case: { id: 'case-1', reference: 8 } };
    const start = (options: Partial<CommandWorkflowStartOptions>): Promise<void> => new CommandWorkflowStart({
      credentialsProvider: {} as CredentialsProvider,
      presenter: new WorkflowPresenterV1(),
      workspaceConfigRepo: { findWorkspace: async () => { throw new Error('No site is looked for'); } } as unknown as WorkspaceConfigRepo,
      resolveTarget: {} as ResolveTarget,
      configLoader: { execute: async () => { throw new Error('No configuration is read'); } },
      localTargets: targets(),
    }).execute({ workflow: 'triage', ...options });

    it('starts a run on a local case without a login', async () => {
      routes['/_walde/dev/cases/operations'] = done(STARTED);
      await start({ local: true, state: '{"message":"Hi"}' });
      expect(sent).toEqual([{ path: '/_walde/dev/cases/operations', body: expect.objectContaining({ op: 'start-execution', workflow: 'triage', state: { message: 'Hi' } }) }]);
      expect(plain(output)).toBe('✓ Started triage\n  Case: #8 (case-1)\n  Run:  run-1');
    });

    it('starts a run as a trigger would', async () => {
      routes['/_walde/dev/workflows/triage/triggers/order'] = done(STARTED);
      await start({ local: true, trigger: 'order', data: '{"message":"2 loaves"}' });
      expect(sent).toEqual([{ path: '/_walde/dev/workflows/triage/triggers/order', body: { apiVersion: '2026-12-23', data: { message: '2 loaves' } } }]);

      routes['/_walde/dev/workflows/triage/triggers/order'] = refused(400, 'Trigger "order" is an event. Use: walde event emit order.paid');
      await start({ local: true, trigger: 'order' });
      expect(plain(errors)).toBe('✗ Trigger "order" is an event. Use: walde event emit order.paid');
    });

    it.each<[Partial<CommandWorkflowStartOptions>, string]>([
      [{ trigger: 'nightly' }, '--trigger needs --local.'],
      [{ local: true, data: '{}' }, '--data needs --trigger. The state of a run is given with --state.'],
      [{ local: true, trigger: 'nightly', state: '{}' }, 'Cannot combine --trigger with --state.'],
      [{ local: true, trigger: 'nightly', requester: 'a' }, 'Cannot combine --trigger with --requester.'],
      [{ local: true, trigger: 'order', data: '[]' }, '--data must hold a JSON object.'],
    ])('refuses %o', async (options, message) => {
      await expect(start(options)).rejects.toThrow(message);
      expect(sent).toEqual([]);
    });
  });
});
