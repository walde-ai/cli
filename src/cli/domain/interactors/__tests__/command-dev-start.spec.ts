import * as fs from 'fs';
import { createRequire } from 'module';
import * as os from 'os';
import * as path from 'path';
import { EventEmitter, PassThrough } from 'stream';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProjectWorkspaceConfig } from '@walde.ai/sdk';

import { CommandDevStart, shouldEmitCloudWatchLine } from '@/cli/domain/interactors/command-dev-start';
import { LOCAL_STORE_GITIGNORE_WARNING, gitignoreStoreWarning } from '@/cli/domain/interactors/gitignore-store-warning';
import { VITE_PROXY_WARNING } from '@/cli/domain/interactors/vite-proxy-warning';
import type { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';
import type { ProcessSpawner, SpawnProcessParams, SpawnedProcess } from '@/cli/domain/ports/out/process-spawner';
import type { WorkspaceRootResolver, WorkspaceWithRoot } from '@/cli/domain/ports/out/workspace-root-resolver';

class FakeProcess extends EventEmitter implements SpawnedProcess {
  readonly stdout: PassThrough | null;
  readonly stderr: PassThrough | null;
  readonly pid = 4242;
  readonly killCalls: Array<NodeJS.Signals | undefined> = [];

  constructor(withStreams: boolean = false) {
    super();
    this.stdout = withStreams ? new PassThrough() : null;
    this.stderr = withStreams ? new PassThrough() : null;
  }

  kill(signal?: NodeJS.Signals): boolean {
    this.killCalls.push(signal);
    return true;
  }
}

let workspaceRoot: string;

const SDK_LINK_PATH = path.join('dev', 'cloud', 'node_modules', '@walde.ai', 'sdk');
const SDK_PACKAGE_ROOT = path.dirname(path.dirname(createRequire(import.meta.url).resolve('@walde.ai/sdk/node')));

function makeWorkspace(files: Record<string, string>): WorkspaceWithRoot {
  workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-command-dev-start-'));
  for (const [relativePath, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(workspaceRoot, relativePath)), { recursive: true });
    fs.writeFileSync(path.join(workspaceRoot, relativePath), content, 'utf8');
  }
  fs.mkdirSync(path.dirname(path.join(workspaceRoot, SDK_LINK_PATH)), { recursive: true });
  fs.symlinkSync(SDK_PACKAGE_ROOT, path.join(workspaceRoot, SDK_LINK_PATH), 'dir');
  return {
    rootPath: workspaceRoot,
    config: { projectId: 'p', ui: { buildCommand: null, workingDirectory: './dev/ui', distFolder: 'dist' } } as unknown as ProjectWorkspaceConfig,
  };
}

class RecordingSpawner implements ProcessSpawner {
  readonly spawns: SpawnProcessParams[] = [];
  readonly processes: FakeProcess[] = [];
  private announceBoth = (): void => undefined;
  /** Resolves once both servers are spawned, however long the checks before them take. */
  readonly bothSpawned = new Promise<void>((resolve) => { this.announceBoth = resolve; });

  constructor(
    private readonly events: string[],
    private readonly autoExit: boolean = true,
    private readonly withStreams: boolean = false,
  ) {}

  spawn(params: SpawnProcessParams): SpawnedProcess {
    this.spawns.push(params);
    this.events.push(params.command === 'npm' ? 'spawn:ui' : 'spawn:api');
    const spawned = new FakeProcess(this.withStreams);
    this.processes.push(spawned);
    if (this.processes.length === 2) {
      this.announceBoth();
    }
    if (this.autoExit && this.processes.length === 2) {
      queueMicrotask((): void => {
        for (const started of this.processes) {
          started.emit('exit', 0, null);
        }
      });
    }
    return spawned;
  }
}

describe('shouldEmitCloudWatchLine', () => {
  it('drops blank and watch status lines and keeps error and nonzero summary lines', () => {
    expect(shouldEmitCloudWatchLine('')).toBe(false);
    expect(shouldEmitCloudWatchLine('   ')).toBe(false);
    expect(shouldEmitCloudWatchLine('[3:10:00 PM] Starting compilation in watch mode...')).toBe(false);
    expect(shouldEmitCloudWatchLine('[3:10:05 PM] File change detected. Starting incremental compilation...')).toBe(false);
    expect(shouldEmitCloudWatchLine('[3:10:06 PM] Found 0 errors. Watching for file changes.')).toBe(false);

    expect(shouldEmitCloudWatchLine('dev/cloud/src/apis/lead.ts(10,5): error TS2684: missing permission')).toBe(true);
    expect(shouldEmitCloudWatchLine('[3:10:06 PM] Found 1 error. Watching for file changes.')).toBe(true);
    expect(shouldEmitCloudWatchLine('[3:10:06 PM] Found 10 errors. Watching for file changes.')).toBe(true);
  });
});

describe('gitignoreStoreWarning', () => {
  it('is the warning for a workspace without a .gitignore', () => {
    expect(gitignoreStoreWarning(null)).toBe(LOCAL_STORE_GITIGNORE_WARNING);
  });

  it('prints nothing when a line reads .walde/ or dev/cloud/.walde/', () => {
    expect(gitignoreStoreWarning('node_modules/\ndist/\n')).toBe(LOCAL_STORE_GITIGNORE_WARNING);
    expect(gitignoreStoreWarning('node_modules/\n.walde/\n')).toBeNull();
    expect(gitignoreStoreWarning('dev/cloud/.walde/\n')).toBeNull();
    expect(gitignoreStoreWarning('node_modules/\r\n  /dev/cloud/.walde/  \r\ndist/\r\n')).toBeNull();
  });

  it('warns for lines that only look like the rule', () => {
    for (const content of ['!.walde/', '# .walde/', 'walde/', '.walde', 'dev/cloud/.walde', 'dev/.walde/', 'dev/cloud/.walde/*']) {
      expect(gitignoreStoreWarning(content), content).toBe(LOCAL_STORE_GITIGNORE_WARNING);
    }
  });
});

/** For a test whose project has cloud code: the command reads from that code which user pools and feeds it declares. */
const LOADS_CODE_TIMEOUT_MS = 20_000;

describe('CommandDevStart local stores and cloud type-checking', () => {
  let events: string[];
  let warnings: string[];
  let stdoutLines: string[];
  let resolver: WorkspaceRootResolver;

  beforeEach(() => {
    events = [];
    warnings = [];
    stdoutLines = [];
    vi.spyOn(console, 'warn').mockImplementation((message): void => {
      warnings.push(String(message));
      events.push('warn');
    });
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown): boolean => {
      stdoutLines.push(String(chunk));
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (workspaceRoot && fs.existsSync(workspaceRoot)) {
      fs.rmSync(path.join(workspaceRoot, SDK_LINK_PATH), { force: true });
      fs.rmSync(workspaceRoot, { recursive: true, force: true });
    }
  });

  function harness(
    files: Record<string, string>,
    options: {
      checkResult?: { passed: boolean; output: string };
      autoExit?: boolean;
      withStreams?: boolean;
      watcherProcess?: FakeProcess;
    } = {},
  ): {
    command: CommandDevStart;
    spawner: RecordingSpawner;
    watcher: FakeProcess;
    checkFn: ReturnType<typeof vi.fn>;
    watchFn: ReturnType<typeof vi.fn>;
  } {
    const workspace = makeWorkspace(files);
    resolver = { findWorkspaceWithRoot: async (): Promise<WorkspaceWithRoot | null> => workspace };
    const spawner = new RecordingSpawner(events, options.autoExit ?? true, options.withStreams ?? false);
    const watcher = options.watcherProcess ?? new FakeProcess(true);
    const checkFn = vi.fn(async () => options.checkResult ?? { passed: true, output: '' });
    const watchFn = vi.fn(() => {
      events.push('spawn:watch');
      return watcher;
    });
    const checker: ICloudTypeChecker = { check: checkFn, watch: watchFn };
    return {
      command: new CommandDevStart(resolver, spawner, checker),
      spawner,
      watcher,
      checkFn,
      watchFn,
    };
  }

  it('passes repeated --tasks-dir flags (tasks/ and apis/), the stores and user pools directories, and their local roots to the dev server', async () => {
    const { command, spawner, checkFn, watchFn } = harness({ 'walde.json': '{}' });

    await command.execute({});

    expect(checkFn).toHaveBeenCalledWith({
      workspaceRoot,
      cloudDirectory: path.join(workspaceRoot, 'dev/cloud'),
    });
    expect(watchFn).toHaveBeenCalledWith({
      workspaceRoot,
      cloudDirectory: path.join(workspaceRoot, 'dev/cloud'),
    });

    const api = spawner.spawns.find((spawn): boolean => spawn.args.includes('--watch'));
    expect(api?.cwd).toBe(workspaceRoot);
    expect(api?.args.slice(api.args.indexOf('--tasks-dir'))).toEqual([
      '--tasks-dir', path.join(workspaceRoot, 'dev/cloud/src/tasks'),
      '--tasks-dir', path.join(workspaceRoot, 'dev/cloud/src/apis'),
      '--stores-dir', path.join(workspaceRoot, 'dev/cloud/src/stores'),
      '--local-store-root', path.join(workspaceRoot, 'dev/cloud/.walde/stores'),
      '--user-pools-dir', path.join(workspaceRoot, 'dev/cloud/src/user-pools'),
      '--local-user-pool-root', path.join(workspaceRoot, 'dev/cloud/.walde/user-pools'),
      '--env-file', path.join(workspaceRoot, 'dev/cloud/.env.local'),
    ]);
    expect(spawner.spawns.find((spawn): boolean => spawn.args.includes('run'))?.cwd).toBe(path.join(workspaceRoot, 'dev/ui'));
  });

  it('writes the registry of the case categories before the type check that reads it', async () => {
    const { command, checkFn } = harness({
      'walde.json': '{}',
      'dev/cloud/src/cases/categories.ts': "import { WaldeCaseCategories } from '@walde.ai/sdk';\nexport class OrderCategories extends WaldeCaseCategories {\n  readonly paths = ['orders'] as const;\n}\n",
    });
    const registries: string[] = [];
    checkFn.mockImplementationOnce(async () => {
      registries.push(fs.readFileSync(path.join(workspaceRoot, 'dev/cloud/src/walde-case-categories-registry.ts'), 'utf8'));
      return { passed: true, output: '' };
    });

    await command.execute({});

    expect(registries).toEqual([expect.stringContaining("import type * as categories from './cases/categories';")]);
  });

  it('warns when a project declares a user pool and dev/ui/vite.config.ts still proxies ^/_walde/api', async () => {
    const { command } = harness({
      'walde.json': '{}',
      '.gitignore': '.walde/\ndev/cloud/.env.local\n',
      'dev/cloud/package.json': JSON.stringify({ name: 'cloud', private: true }),
      'dev/cloud/src/user-pools/users.ts': "import { WaldeUserPool } from '@walde.ai/sdk';\nexport class UsersUserPool extends WaldeUserPool {}\n",
      'dev/ui/vite.config.ts': "export default { server: { proxy: { '^/_walde/api': { target: 'http://localhost:3001' } } } };\n",
    });

    await command.execute({});

    expect(warnings).toEqual([VITE_PROXY_WARNING]);
  }, LOADS_CODE_TIMEOUT_MS);

  it('warns when a project declares a feed and no user pool, because the page reads the manifest of the feeds', async () => {
    const { command } = harness({
      'walde.json': '{}',
      '.gitignore': '.walde/\ndev/cloud/.env.local\n',
      'dev/cloud/package.json': JSON.stringify({ name: 'cloud', private: true }),
      'dev/cloud/src/feeds/announcements.ts': [
        "import { WaldeAuth, WaldeFeed, WaldeInput } from '@walde.ai/sdk';",
        'export class Announcements extends WaldeFeed {',
        '  readonly params = WaldeInput.none();',
        '  readonly message = { safeParse: (data: unknown) => ({ success: true as const, data: data as { text: string } }) };',
        '  readonly auth = WaldeAuth.public();',
        '}',
        '',
      ].join('\n'),
      'dev/ui/vite.config.ts': "export default { server: { proxy: { '^/_walde/api': { target: 'http://localhost:3001' } } } };\n",
    });

    await command.execute({});

    expect(warnings).toEqual([VITE_PROXY_WARNING]);
  }, LOADS_CODE_TIMEOUT_MS);

  it('prints no Vite proxy warning when dev/ui/vite.config.ts proxies ^/_walde', async () => {
    const { command } = harness({
      'walde.json': '{}',
      '.gitignore': '.walde/\ndev/cloud/.env.local\n',
      'dev/cloud/package.json': JSON.stringify({ name: 'cloud', private: true }),
      'dev/cloud/src/user-pools/users.ts': "import { WaldeUserPool } from '@walde.ai/sdk';\nexport class UsersUserPool extends WaldeUserPool {}\n",
      'dev/ui/vite.config.ts': "export default { server: { proxy: { '^/_walde': { target: 'http://localhost:3001' } } } };\n",
    });

    await command.execute({});

    expect(warnings).toEqual([]);
  }, LOADS_CODE_TIMEOUT_MS);

  it('prefixes type-check errors with [api] and exits before spawning either server', async () => {
    const { command, spawner, watchFn } = harness(
      { 'walde.json': '{}' },
      {
        checkResult: {
          passed: false,
          output: 'dev/cloud/src/apis/lead.ts(12,5): error TS2684: missing permission\nSecond line',
        },
      },
    );

    await expect(command.execute({})).rejects.toThrow(
      '[api] the cloud code does not type-check; fix the errors above and run walde dev again.',
    );

    expect(spawner.spawns).toEqual([]);
    expect(watchFn).not.toHaveBeenCalled();
    expect(stdoutLines.join('')).toContain('[api] dev/cloud/src/apis/lead.ts(12,5): error TS2684: missing permission\n');
    expect(stdoutLines.join('')).toContain('[api] Second line\n');
  });

  it('filters watcher status lines, keeps error and nonzero summary lines under [api], survives watcher exit, and kills watcher on shutdown', async () => {
    const watcher = new FakeProcess(true);
    const { command, spawner } = harness(
      { 'walde.json': '{}', '.gitignore': '.walde/\ndev/cloud/.env.local\n' },
      { autoExit: false, watcherProcess: watcher },
    );

    const runPromise = command.execute({});
    // execute() starts the watcher and waits in the turn that spawns both servers.
    await Promise.race([spawner.bothSpawned, runPromise]);

    watcher.stdout!.write(
      [
        '[3:00:00 PM] Starting compilation in watch mode...',
        '[3:00:01 PM] Found 0 errors. Watching for file changes.',
        '[3:00:05 PM] File change detected. Starting incremental compilation...',
        'dev/cloud/src/apis/lead.ts(9,5): error TS2684: missing permission',
        '[3:00:06 PM] Found 1 error. Watching for file changes.',
        '',
      ].join('\n'),
    );

    // Watcher exiting for any reason must stop nothing.
    watcher.emit('exit', 1, null);
    expect(spawner.processes[0].killCalls).toEqual([]);
    expect(spawner.processes[1].killCalls).toEqual([]);

    const emitted = stdoutLines.join('');
    expect(emitted).not.toContain('Starting compilation');
    expect(emitted).not.toContain('Found 0 errors');
    expect(emitted).not.toContain('File change detected');
    expect(emitted).toContain('[api] dev/cloud/src/apis/lead.ts(9,5): error TS2684: missing permission\n');
    expect(emitted).toContain('[api] [3:00:06 PM] Found 1 error. Watching for file changes.\n');

    // Now end API and UI cleanly so the command resolves.
    spawner.processes[0].emit('exit', 0, null);
    spawner.processes[1].emit('exit', 0, null);
    await runPromise;
  });

  it('writes the address that Vite prints for the tasks, and forgets the one of the run before', async () => {
    const addressFile = (): string => path.join(workspaceRoot, 'dev/cloud/.walde/site-url');
    const { command, spawner } = harness(
      { 'walde.json': '{}', '.gitignore': '.walde/\ndev/cloud/.env.local\n', 'dev/cloud/.walde/site-url': 'http://localhost:9999\n' },
      { autoExit: false, withStreams: true },
    );

    const runPromise = command.execute({});
    await vi.waitFor(() => expect(spawner.processes).toHaveLength(2));
    expect(fs.existsSync(addressFile())).toBe(false);

    const ui = spawner.processes[1];
    ui.stdout!.write('  VITE v8.0.1  ready in 320 ms\n\n  ➜  Local:   http://localhost:51');
    ui.stdout!.write('74/\n  ➜  Network: use --host to expose\n');
    await vi.waitFor(() => expect(fs.readFileSync(addressFile(), 'utf8')).toBe('http://localhost:5174\n'));
    expect(stdoutLines.join('')).toContain('[ui]   ➜  Local:   http://localhost:5174/\n[ui]   ➜  Network: use --host to expose\n');

    spawner.processes[0].emit('exit', 0, null);
    ui.emit('exit', 0, null);
    await runPromise;
  });

  it('kills the watcher when API/UI shut down', async () => {
    const watcher = new FakeProcess(true);
    const { command, spawner } = harness(
      { 'walde.json': '{}', '.gitignore': '.walde/\ndev/cloud/.env.local\n' },
      { autoExit: false, watcherProcess: watcher },
    );

    const runPromise = command.execute({});
    await Promise.race([spawner.bothSpawned, runPromise]);

    spawner.processes[0].emit('exit', 0, null);
    spawner.processes[1].emit('exit', 0, null);
    await runPromise;

    expect(watcher.killCalls).toEqual(['SIGTERM']);
  });

  it('prints the warning before it spawns when no line of the .gitignore ignores the local store data or .env.local', async () => {
    const { command } = harness({ 'walde.json': '{}', '.gitignore': 'node_modules/\ndist/\n' });

    await command.execute({});

    expect(warnings[0]).toBe(LOCAL_STORE_GITIGNORE_WARNING);
    expect(warnings[1]).toContain('dev/cloud/.env.local');
    expect(events[0]).toBe('warn');
    expect(events[1]).toBe('warn');
    expect(events[2]).toBe('spawn:api');
  });

  it('prints the warning for a workspace without a .gitignore', async () => {
    const { command } = harness({ 'walde.json': '{}' });

    await command.execute({});

    expect(warnings[0]).toBe(LOCAL_STORE_GITIGNORE_WARNING);
    expect(warnings[1]).toContain('dev/cloud/.env.local');
  });

  it('prints nothing when the .gitignore ignores the local store data and .env.local', async () => {
    for (const gitignore of [
      'node_modules/\ndist/\n.walde/\ndev/cloud/.env.local\n',
      'node_modules/\ndist/\ndev/cloud/.walde/\n.env.local\n',
    ]) {
      const { command } = harness({ 'walde.json': '{}', '.gitignore': gitignore });
      await command.execute({});
    }

    expect(warnings).toEqual([]);
  });

  it('still fails with the workspace guidance outside a workspace', async () => {
    resolver = { findWorkspaceWithRoot: async (): Promise<WorkspaceWithRoot | null> => null };
    const spawner = new RecordingSpawner(events);
    const checker: ICloudTypeChecker = { check: vi.fn(), watch: vi.fn() };

    await expect(new CommandDevStart(resolver, spawner, checker).execute({})).rejects.toThrow(/walde\.json/);
    expect(warnings).toEqual([]);
    expect(spawner.spawns).toEqual([]);
  });
});
