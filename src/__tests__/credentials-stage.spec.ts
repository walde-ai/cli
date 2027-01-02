import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { Command } from 'commander';

/**
 * Where `walde credentials` renews a token that is about to expire, and what it
 * says when it cannot, seen from the entry point of the binary. Localhost plays
 * the Walde API of two environments, `/default` and `/beta`, and Cognito: each
 * environment has its own address and client id, as two real ones do.
 */

interface Renewal {
  readonly path: string;
  /** The app client that a Cognito refresh names. */
  readonly clientId?: string;
}

/** What the platform or Cognito answers to every renewal: a new token, or this refusal. */
type Refusal = { readonly status: number; readonly body: object };

describe('the renewal of a token by walde credentials', { timeout: 60_000 }, () => {
  const VARIABLES = ['HOME', 'WALDE_API_ENDPOINT', 'AWS_ENDPOINT_URL_COGNITO_IDENTITY_PROVIDER'];
  const original = {
    variables: new Map(VARIABLES.map((name) => [name, process.env[name]])),
    cwd: process.cwd(),
    exitCode: process.exitCode,
  };
  let root: string;
  let address: string;
  let server: Server;
  let renewals: Renewal[];
  let refusal: Refusal | null;
  let stdout: string[];
  let stderr: string[];

  beforeEach(async () => {
    renewals = [];
    refusal = null;
    stdout = [];
    stderr = [];
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const cognito = request.url === '/cognito/';
        const clientId = cognito ? (JSON.parse(Buffer.concat(chunks).toString()) as { ClientId: string }).ClientId : undefined;
        renewals.push(cognito ? { path: request.url!, clientId } : { path: request.url! });
        const renewed = cognito ? { AuthenticationResult: { AccessToken: RENEWED, IdToken: RENEWED } } : { payload: { runToken: RENEWED }, metadata: {} };
        response.writeHead(refusal?.status ?? 200, { 'content-type': cognito ? 'application/x-amz-json-1.1' : 'application/json' });
        response.end(JSON.stringify(refusal?.body ?? renewed));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'walde-credentials-stage-')));
    fs.mkdirSync(path.join(root, '.walde'));
    write('walde.json', { endpoint: `${address}/default`, clientId: 'client-of-default' });
    write('walde.beta.json', { endpoint: `${address}/beta`, clientId: 'client-of-beta' });

    process.env.HOME = root;
    process.env.AWS_ENDPOINT_URL_COGNITO_IDENTITY_PROVIDER = `${address}/cognito`;
    delete process.env.WALDE_API_ENDPOINT;
    process.chdir(root);
    process.exitCode = undefined;
    vi.spyOn(console, 'log').mockImplementation((...words: unknown[]) => void stdout.push(words.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...words: unknown[]) => void stderr.push(words.join(' ')));
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    process.chdir(original.cwd);
    process.exitCode = original.exitCode;
    for (const [name, value] of original.variables) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
    fs.rmSync(root, { recursive: true, force: true });
    await new Promise((resolve) => server.close(resolve));
  });

  function write(name: string, content: object): void {
    fs.writeFileSync(path.join(root, '.walde', name), JSON.stringify(content));
  }

  function read(name: string): unknown {
    return JSON.parse(fs.readFileSync(path.join(root, '.walde', name), 'utf-8'));
  }

  async function walde(...words: string[]): Promise<void> {
    vi.resetModules();
    const parse = vi.spyOn(Command.prototype, 'parse').mockReturnThis();
    await import('@/index');
    const program = parse.mock.contexts[0] as Command;
    parse.mockRestore();
    await program.parseAsync(words, { from: 'user' });
  }

  const COMMANDS = ['get', 'get-token', 'refresh'];

  describe.each(COMMANDS)('walde credentials %s', (command) => {
    it('renews a login with the client id of the stage, and writes it to the file of the stage', async () => {
      write('credentials.json', LOGIN);
      write('credentials.beta.json', LOGIN);
      await walde('--stage', 'beta', 'credentials', command);
      expect(renewals).toEqual([{ path: '/cognito/', clientId: 'client-of-beta' }]);
      expect(read('credentials.beta.json')).toEqual({ accessToken: RENEWED, refreshToken: 'login-refresh-token', idToken: RENEWED });
      expect(read('credentials.json')).toEqual(LOGIN);
    });

    it('renews a run token at the endpoint of the stage, and writes it to the file of the stage', async () => {
      write('credentials.json', RUN);
      write('credentials.beta.json', RUN);
      await walde('--stage', 'beta', 'credentials', command);
      expect(renewals).toEqual([{ path: '/beta/v1/runs/token/refresh' }]);
      expect(read('credentials.beta.json')).toEqual({ accessToken: RENEWED, refreshToken: RENEWED, idToken: RENEWED });
      expect(read('credentials.json')).toEqual(RUN);
    });

    it('renews a run token at the endpoint of WALDE_API_ENDPOINT', async () => {
      process.env.WALDE_API_ENDPOINT = `${address}/variable`;
      write('credentials.json', RUN);
      await walde('credentials', command);
      expect(renewals).toEqual([{ path: '/variable/v1/runs/token/refresh' }]);
    });

    it('uses the settings without a stage when the run names none', async () => {
      write('credentials.json', LOGIN);
      await walde('credentials', command);
      expect(renewals).toEqual([{ path: '/cognito/', clientId: 'client-of-default' }]);
    });
  });

  it('keeps the sign-ins of two accounts on one environment apart, for a stage that has only credentials', async () => {
    fs.rmSync(path.join(root, '.walde', 'walde.json'));
    fs.rmSync(path.join(root, '.walde', 'walde.beta.json'));
    write('credentials.json', LOGIN);
    write('credentials.beta.json', LOGIN);
    await walde('--stage', 'beta', 'credentials', 'get-token');
    await walde('credentials', 'get-token');
    expect(renewals).toHaveLength(2);
    expect(renewals[1]).toEqual(renewals[0]);
    expect(read('credentials.beta.json')).toMatchObject({ idToken: RENEWED });
  });

  it('prints the renewed token for a script, and nothing else', async () => {
    write('credentials.beta.json', LOGIN);
    await walde('--stage', 'beta', 'credentials', 'get-token');
    expect(stdout).toEqual([RENEWED]);
  });

  describe.each(COMMANDS)('walde credentials %s, when it cannot renew the token', (command) => {
    const NOT_RENEWED = '✗ The token could not be renewed.';

    function expectFailure(...lines: unknown[]): void {
      expect(stderr).toEqual(lines);
      expect(stdout).toEqual([]);
      expect(process.exitCode).toBe(1);
    }

    it('says that the sign-in is over when Cognito refuses its refresh token, and how to start a new one', async () => {
      refusal = { status: 400, body: { __type: 'NotAuthorizedException', message: 'Refresh Token has expired' } };
      write('credentials.beta.json', LOGIN);
      await walde('--stage', 'beta', 'credentials', command);
      expectFailure('✗ The sign-in is over, and its tokens cannot be renewed.', 'Start a new one with: walde login --stage beta');
      expect(read('credentials.beta.json')).toEqual(LOGIN);
    });

    it('names the login without a stage for a run without one', async () => {
      refusal = { status: 400, body: { __type: 'NotAuthorizedException', message: 'Refresh Token has been revoked' } };
      write('credentials.json', LOGIN);
      await walde('credentials', command);
      expectFailure('✗ The sign-in is over, and its tokens cannot be renewed.', 'Start a new one with: walde login');
    });

    it('gives the reason, and asks for no login, when Cognito answers with an error', async () => {
      refusal = { status: 500, body: { __type: 'InternalErrorException', message: 'Something broke' } };
      write('credentials.beta.json', LOGIN);
      await walde('--stage', 'beta', 'credentials', command);
      expectFailure(NOT_RENEWED, 'Reason: Failed to refresh tokens: Something broke');
    });

    it('gives the reason, and asks for no login, when the network is down', async () => {
      await new Promise((resolve) => server.close(resolve));
      write('credentials.beta.json', LOGIN);
      await walde('--stage', 'beta', 'credentials', command);
      expectFailure(NOT_RENEWED, expect.stringMatching(/^Reason: Failed to refresh tokens: connect ECONNREFUSED/));
    });

    it('asks for no login in a container, whose run token no login replaces', async () => {
      refusal = { status: 401, body: { payload: {}, metadata: { error: 'The run is over' } } };
      write('credentials.beta.json', RUN);
      await walde('--stage', 'beta', 'credentials', command);
      expectFailure(NOT_RENEWED, 'Reason: Run token refresh failed (401): The run is over');
    });

    it('says that there are no credentials only when nobody has signed in on this stage', async () => {
      write('credentials.json', LOGIN);
      await walde('--stage', 'beta', 'credentials', command);
      expectFailure('✗ No credentials found', 'Run "walde login --stage beta" to authenticate');
      expect(renewals).toEqual([]);
    });
  });
});

function token(secondsLeft: number, claims: object = {}): string {
  return `e30.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsLeft, ...claims })).toString('base64url')}.sig`;
}

const RENEWED = token(3600);
const EXPIRING = token(60);
const EXPIRING_RUN = token(60, { type: 'run' });
const LOGIN = { accessToken: EXPIRING, refreshToken: 'login-refresh-token', idToken: EXPIRING };
const RUN = { accessToken: EXPIRING_RUN, refreshToken: EXPIRING_RUN, idToken: EXPIRING_RUN };
