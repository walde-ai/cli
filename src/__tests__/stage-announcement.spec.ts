import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Command } from 'commander';

/**
 * The line that names the endpoint of a stage without one (#2612), seen from
 * the entry points: each test runs the program of the binary, in a home
 * folder and a workspace of its own. The commands need no sign-in and send no
 * request.
 */

const LINE = 'No endpoint is set for the stage "beta", so it uses https://api.gamma.walde.ai.';

describe('the endpoint of a named stage', { timeout: 60_000 }, () => {
  const original = { home: process.env.HOME, endpoint: process.env.WALDE_API_ENDPOINT, cwd: process.cwd(), exitCode: process.exitCode };
  let root: string;
  let stdout: string[];
  let stderr: string[];

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'walde-stage-line-')));
    fs.mkdirSync(path.join(root, 'home', '.walde'), { recursive: true });
    fs.mkdirSync(path.join(root, 'workspace'));
    process.env.HOME = path.join(root, 'home');
    delete process.env.WALDE_API_ENDPOINT;
    process.chdir(path.join(root, 'workspace'));
    stdout = [];
    stderr = [];
    vi.spyOn(console, 'log').mockImplementation((...words: unknown[]) => void stdout.push(words.join(' ')));
    vi.spyOn(console, 'error').mockImplementation((...words: unknown[]) => void stderr.push(words.join(' ')));
    vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.chdir(original.cwd);
    process.exitCode = original.exitCode;
    restore('HOME', original.home);
    restore('WALDE_API_ENDPOINT', original.endpoint);
    fs.rmSync(root, { recursive: true, force: true });
  });

  function restore(name: string, value: string | undefined): void {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }

  function settings(folder: 'home/.walde' | 'workspace', name: string, content: object): void {
    fs.writeFileSync(path.join(root, folder, name), JSON.stringify(content));
  }

  /** Loads the entry point, which builds the whole program, and runs these words on it to the end. */
  async function run(entry: '@/index' | '@/dev', ...words: string[]): Promise<void> {
    vi.resetModules();
    const parse = vi.spyOn(Command.prototype, 'parse').mockReturnThis();
    await (entry === '@/index' ? import('@/index') : import('@/dev'));
    const program = parse.mock.contexts[0] as Command;
    parse.mockRestore();
    await program.parseAsync(words, { from: 'user' });
  }

  async function walde(...words: string[]): Promise<void> {
    await run('@/index', ...words);
  }

  it('comes first and once, on stderr, and the command goes on', async () => {
    await walde('--stage', 'beta', 'credentials', 'get');
    expect(stderr[0]).toBe(LINE);
    expect(stderr.filter((line) => line.includes('No endpoint is set'))).toHaveLength(1);
    expect(stderr.join('\n')).toContain('No credentials found');
    expect(stdout).toEqual([]);
  });

  it.each([
    ['before the command', ['--stage', 'beta', 'login', '--new-password-stdin']],
    ['after it', ['login', '--new-password-stdin', '--stage', 'beta']],
  ])('comes before walde login asks for anything, with --stage %s', async (_where, words) => {
    await walde(...words);
    expect(stderr).toEqual([LINE, '--new-password-stdin reads both passwords from stdin, so it needs --password-stdin.']);
    expect(stdout).toEqual([]);
  });

  it('also comes when the files of the stage set other settings only, and not from the files without a stage', async () => {
    settings('home/.walde', 'walde.beta.json', { clientId: 'beta-client', region: 'eu-central-1' });
    settings('home/.walde', 'walde.json', { endpoint: 'https://home.example.com' });
    await walde('--stage', 'beta', 'credentials', 'get');
    expect(stderr[0]).toBe(LINE);
  });

  it.each(['home/.walde', 'workspace'] as const)('stays away when a file in %s sets the endpoint of the stage', async (folder) => {
    settings(folder, 'walde.beta.json', { endpoint: 'https://beta.example.com' });
    await walde('--stage', 'beta', 'credentials', 'get');
    expect(stderr.join('\n')).not.toContain('No endpoint is set');
  });

  it('stays away when WALDE_API_ENDPOINT sets the endpoint', async () => {
    process.env.WALDE_API_ENDPOINT = 'https://given.example.com';
    await walde('--stage', 'beta', 'credentials', 'get');
    expect(stderr.join('\n')).not.toContain('No endpoint is set');
  });

  it.each([[[]], [['--stage', '']]])('stays away without the name of a stage (%j)', async (words) => {
    await walde(...words, 'credentials', 'get');
    expect(stderr.join('\n')).not.toContain('No endpoint is set');
  });

  it('leaves a file with an empty endpoint to the command, which reports it', async () => {
    settings('home/.walde', 'walde.beta.json', { endpoint: '' });
    await walde('--stage', 'beta', 'login', '--new-password-stdin');
    expect(stderr.join('\n')).toContain('Missing required configuration: endpoint');
    expect(stderr.join('\n')).not.toContain('No endpoint is set');
  });

  it('stays away in the development build, which talks to the mock server', async () => {
    await run('@/dev', '--stage', 'beta', 'login', '--new-password-stdin');
    expect(stderr).toEqual(['--new-password-stdin reads both passwords from stdin, so it needs --password-stdin.']);
  });
});
