import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CredentialsProvider } from '@walde.ai/sdk';

import { FeedRouteServer } from '@/cli/domain/interactors/__tests__/feed-command-fakes';
import type { IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { FeedPresenterV1 } from '@/cli/infra/presenters/feed-presenter-v1';
import { createFeedCommandGroup } from '../index';

/** What `process.exit` does to a command here: it ends it. */
class Exited extends Error {
  constructor(readonly code: number | string | null | undefined) {
    super(`exit ${String(code)}`);
  }
}

/**
 * The `walde feed` commands as a terminal runs them: the arguments, the two
 * streams and the exit code, for every case of the table of spec
 * issues/2026-12-22-walde-reactivity spec-03. The dev server is a stand-in
 * that answers its documented refusals.
 */
describe('walde feed', () => {
  let targetPath: string;
  let server: FeedRouteServer;
  let out: string[];
  let errors: string[];

  beforeEach(async () => {
    out = [];
    errors = [];
    process.exitCode = undefined;
    vi.spyOn(console, 'log').mockImplementation((line: string) => void out.push(line));
    vi.spyOn(console, 'error').mockImplementation((line: string) => void errors.push(line));
    vi.spyOn(process, 'exit').mockImplementation((code) => { throw new Exited(code); });
    targetPath = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-feed-'));
    for (const pool of ['customers', 'staff']) {
      fs.mkdirSync(path.join(targetPath, 'dev/cloud/src/user-pools'), { recursive: true });
      fs.writeFileSync(path.join(targetPath, `dev/cloud/src/user-pools/${pool}.ts`), '// a user pool');
    }
    server = new FeedRouteServer();
    await server.start();
  });

  afterEach(async () => {
    await server.stop();
    fs.rmSync(targetPath, { recursive: true, force: true });
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  /** Runs one command, and answers its exit code. */
  async function walde(...args: string[]): Promise<number> {
    const command = createFeedCommandGroup({
      credentialsProvider: {} as CredentialsProvider,
      configLoader: { execute: async () => { throw new Error('unused'); } },
      presenter: new FeedPresenterV1(),
      projectRepository: {} as IProjectRepository,
    });
    try {
      await command.parseAsync(args, { from: 'user' });
      return Number(process.exitCode ?? 0);
    } catch (error) {
      if (error instanceof Exited) {
        return Number(error.code);
      }
      throw error;
    }
  }

  const create = async (...args: string[]): Promise<number> => await walde('create', '--target-path', targetPath, ...args);

  it('creates a feed', async () => {
    expect(await create('--name', 'OrderStatus', '--pool', 'customers', '--param', 'orderId', '--param', 'region')).toBe(0);
    expect(out).toEqual(["✓ Created feed 'OrderStatus'", '  Feed:  dev/cloud/src/feeds/order-status.ts', '  Class: OrderStatus']);
    expect(fs.readFileSync(path.join(targetPath, 'dev/cloud/src/feeds/order-status.ts'), 'utf8')).toContain('z.object({ orderId: z.string(), region: z.string() })');
  });

  it.each([
    ['nobody to listen', ['--name', 'OrderStatus'], 'Say who may listen: pass --public, or --pool <name> for the signed-in users of a pool.'],
    ['two audiences', ['--name', 'OrderStatus', '--public', '--pool', 'staff'], 'Say who may listen: pass --public, or --pool <name> for the signed-in users of a pool.'],
    ['an unknown pool', ['--name', 'OrderStatus', '--pool', 'clients'], "This project declares no user pool named 'clients'. Pools: customers, staff."],
    ['a name of another form', ['--name', 'order status', '--public'], 'walde feed create requires --name to be the feed\'s PascalCase name of at most 50 characters (OrderStatus); received "order status".'],
    ['a parameter that is no identifier', ['--name', 'OrderStatus', '--public', '--param', 'order-id'], 'A parameter name starts with a letter and continues with letters and digits; received "order-id".'],
  ])('create refuses %s', async (_case, args, message) => {
    expect(await create(...args)).toBe(1);
    expect(errors).toEqual([message]);
    expect(out).toEqual([]);
  });

  it('create refuses an existing file', async () => {
    await create('--name', 'OrderStatus', '--public');
    out.length = 0;
    expect(await create('--name', 'OrderStatus', '--public')).toBe(1);
    expect(errors).toEqual(['dev/cloud/src/feeds/order-status.ts already exists.']);
    expect(out).toEqual([]);
  });

  it('publishes, as text and as JSON, and counts nobody as a success', async () => {
    const published = { id: 'm-1', publishedAt: '2026-12-22T10:15:30.123Z', subscriptions: 0 };
    server.answer = (_request, response) => response.end(JSON.stringify(published));
    const args = ['publish', 'announcements', '--message', '{"text":"Hello"}', '--port', String(server.port)];

    expect(await walde(...args)).toBe(0);
    expect(await walde(...args, '--format', 'json')).toBe(0);
    expect(out).toEqual(['Published announcements (message m-1) to 0 subscriptions', JSON.stringify(published)]);
  });

  it.each([
    ['publish', ['--message', '{}'], 404, 'unknown-feed', "This project declares no feed named 'order-status'. Feeds: announcements."],
    ['listen', [], 404, 'unknown-feed', "This project declares no feed named 'order-status'. Feeds: announcements."],
    ['publish', ['--message', '{}'], 400, 'params-required', "Feed 'order-status' has parameters; pass --params with a JSON object."],
    ['publish', ['--message', '{"status":"lost"}'], 400, 'message-invalid', "Feed 'order-status' refused the message: status (Invalid option: expected one of \"paid\"|\"shipped\")"],
  ] as const)('%s prints the refusal of walde dev: %s %i %s', async (command, args, status, code, message) => {
    server.refuse(status, code, message);
    expect(await walde(command, 'order-status', ...args, '--port', String(server.port))).toBe(1);
    expect(errors).toEqual([message]);
    expect(out).toEqual([]);
  });

  it('publish requires a message', async () => {
    expect(await walde('publish', 'order-status', '--port', String(server.port))).toBe(1);
    expect(await walde('publish', 'order-status', '--message', 'shipped', '--port', String(server.port))).toBe(1);
    const message = 'walde feed publish requires --message with the message, as a JSON object.';
    expect(errors).toEqual([message, message]);
  });

  it.each([['publish', ['--message', '{}']], ['listen', []]] as const)('%s says that walde dev is not running', async (command, args) => {
    const { port } = server;
    await server.stop();
    expect(await walde(command, 'order-status', ...args, '--port', String(port))).toBe(1);
    expect(errors).toEqual([`walde dev is not running on port ${port}. Start it with: walde dev`]);
    await server.start();
  });

  it('listen exits 1 when walde dev stops', async () => {
    server.stream([], true);
    expect(await walde('listen', 'order-status', '--port', String(server.port))).toBe(1);
    expect(errors).toEqual(['walde dev stopped.']);
  });

  it.each([
    ['text', ['Listening to order-status on walde dev. Press Ctrl+C to stop.', '2026-12-22T10:15:30.123Z  {"orderId":"o-42"}  {"status":"shipped"}']],
    ['json', ['{"id":"m-1","publishedAt":"2026-12-22T10:15:30.123Z","params":{"orderId":"o-42"},"message":{"status":"shipped"}}']],
  ])('listen prints messages as %s until Ctrl+C, which exits 0', async (format, expected) => {
    server.stream([{ id: 'm-1', publishedAt: '2026-12-22T10:15:30.123Z', params: { orderId: 'o-42' }, message: { status: 'shipped' } }], false);
    const before = process.listenerCount('SIGINT');
    const ended = walde('listen', 'order-status', '--port', String(server.port), '--format', format);
    for (let turn = 0; turn < 400 && out.length < expected.length; turn += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    process.emit('SIGINT');

    expect(await ended).toBe(0);
    expect(out).toEqual(expected);
    expect(errors).toEqual([]);
    expect(process.listenerCount('SIGINT')).toBe(before);
  });
});
