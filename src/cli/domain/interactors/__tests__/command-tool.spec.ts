import * as fs from 'fs';
import * as http from 'http';
import type { AddressInfo } from 'net';
import * as os from 'os';
import * as path from 'path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';
import { CommandToolCreate } from '@/cli/domain/interactors/command-tool-create';
import { CommandToolRun } from '@/cli/domain/interactors/command-tool-run';
import { ToolPresenterJson } from '@/cli/infra/presenters/tool-presenter-json';
import { ToolPresenterV1 } from '@/cli/infra/presenters/tool-presenter-v1';

const output: string[] = [];
const errors: string[] = [];

beforeEach(() => {
  output.length = 0;
  errors.length = 0;
  process.exitCode = undefined;
  vi.spyOn(console, 'log').mockImplementation((line: string) => { output.push(String(line)); });
  vi.spyOn(console, 'error').mockImplementation((line: string) => { errors.push(String(line)); });
});

afterEach(() => {
  process.exitCode = undefined;
  vi.restoreAllMocks();
});

describe('walde tool create', () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-tool-'));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('writes the file and prints it, its class and the name the model sees', async () => {
    await new CommandToolCreate(new ToolPresenterV1()).execute({ name: 'GetOrder', targetPath: root });
    expect(output).toEqual([
      "✓ Created tool 'GetOrder'",
      '  Tool:  dev/cloud/src/tools/get-order.ts',
      '  Class: GetOrder',
      '  Name:  get_order',
    ]);
    expect(fs.existsSync(path.join(root, 'dev/cloud/src/tools/get-order.ts'))).toBe(true);
  });

  it('refuses an existing file', async () => {
    const create = (): Promise<void> => new CommandToolCreate(new ToolPresenterV1()).execute({ name: 'GetOrder', targetPath: root });
    await create();
    await expect(create()).rejects.toThrow(new UserError('dev/cloud/src/tools/get-order.ts already exists.'));
  });
});

/** The dev server here answers the documents of the route; the real one is covered by the SDK's own suite and by the integration suite. */
describe('walde tool run', () => {
  let server: http.Server;
  let port: number;
  let answer: { status: number; body: unknown };
  const requests: { url: string; header: unknown; body: unknown }[] = [];

  beforeEach(async () => {
    requests.length = 0;
    server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        requests.push({ url: request.url ?? '', header: request.headers['x-walde-dev'], body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        response.statusCode = answer.status;
        response.end(JSON.stringify(answer.body));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  const run = (data: string, person?: string): Promise<void> => new CommandToolRun(new ToolPresenterV1()).execute({
    toolName: 'get-order', data, port, ...(person !== undefined ? { person } : {}),
  });

  it('prints the result of a run that succeeded', async () => {
    answer = { status: 200, body: { kind: 'succeeded', output: { status: 'shipped', items: ['SKU-1'] }, durationMs: 14 } };
    await run('{"orderId":"1042"}', '{"email":"anna@example.com","name":"Anna Rossi","language":"it"}');
    expect(output.join('\n')).toBe('get_order: succeeded in 14 ms\n{\n  "status": "shipped",\n  "items": ["SKU-1"]\n}');
    expect(process.exitCode).toBe(0);
    expect(requests).toEqual([{
      url: '/_walde/dev/tools/get-order',
      header: '1',
      body: { input: { orderId: '1042' }, person: { email: 'anna@example.com', name: 'Anna Rossi', language: 'it' } },
    }]);
  });

  it('names a user of a user pool as the person, and prints why walde dev refuses one', async () => {
    const person = { email: 'anna@example.com', name: 'Anna Rossi', language: 'it', user: { scope: 'pool', pool: 'members', userId: 'u-1' } };
    answer = { status: 200, body: { kind: 'succeeded', output: 1, durationMs: 14 } };
    await run('{}', JSON.stringify(person));
    expect(requests[0].body).toEqual({ input: {}, person });

    const error = 'The member "user" of the person must be { "scope": "walde", "userId" } or { "scope": "pool", "pool", "userId" }.';
    answer = { status: 400, body: { code: 'invalid-body', error } };
    await expect(run('{}', JSON.stringify({ ...person, user: 'u-1' }))).rejects.toThrow(error);
  });

  it('prints the issues of an input that is not valid', async () => {
    const issues = [{ path: ['orderId'], message: 'Invalid input: expected string, received number' }];
    answer = { status: 200, body: { kind: 'invalid-input', message: 'x', issues } };
    await run('{"orderId":1042}');
    expect(output).toEqual(['get_order: the input is not valid: orderId (Invalid input: expected string, received number)']);
    expect(process.exitCode).toBe(1);
    expect(requests[0].body).toMatchObject({ person: null });
  });

  it('prints a failure and what the model would receive', async () => {
    answer = { status: 200, body: { kind: 'failed', message: 'There is no order 7.', shownToModel: 'There is no order 7.', durationMs: 9 } };
    await run('{"orderId":"7"}');
    expect(output).toEqual(['get_order: failed in 9 ms: There is no order 7.', 'The model would receive: Error: There is no order 7.']);
    expect(process.exitCode).toBe(1);
  });

  it('prints the issues of a result that does not match, and what the model would receive', async () => {
    const message = 'get_order returned a result that does not match its output schema.';
    answer = { status: 200, body: { kind: 'invalid-output', message, issues: [{ path: ['status'], message: 'Required' }] } };
    await run('{}');
    expect(output).toEqual(['get_order: the result does not match its output schema: status (Required)', `The model would receive: Error: ${message}`]);
    expect(process.exitCode).toBe(1);
  });

  it('prints an unknown tool with the names of the workspace', async () => {
    const error = 'No tool "get-ordr" in dev/cloud/src/tools. The tools are: get-order.';
    answer = { status: 404, body: { code: 'unknown-tool', error } };
    await run('{}');
    expect(errors).toEqual([error]);
    expect(process.exitCode).toBe(1);
  });

  it('names the port when walde dev is not running', async () => {
    await new Promise((resolve) => server.close(resolve));
    await run('{}');
    expect(errors).toEqual([`walde dev is not running on port ${port}. Start it with: walde dev`]);
    expect(process.exitCode).toBe(1);
  });

  it('refuses an option that is not the JSON it must be, before it calls anyone', async () => {
    await expect(run('nope')).rejects.toThrow(/^walde tool run --data must be JSON; received "nope"/);
    await expect(run('{}', '{"email":"anna@example.com"}')).rejects.toThrow('walde tool run --person must have the members "email", "name" and "language", each a string.');
    expect(requests).toEqual([]);
  });

  it('prints one JSON document per run with --format json', async () => {
    const outcome = { kind: 'succeeded', output: 1, durationMs: 3 };
    answer = { status: 200, body: outcome };
    await new CommandToolRun(new ToolPresenterJson()).execute({ toolName: 'get-order', data: '{}', port });
    expect(output.map((line) => JSON.parse(line) as unknown)).toEqual([{ tool: 'get_order', outcome }]);
  });
});
