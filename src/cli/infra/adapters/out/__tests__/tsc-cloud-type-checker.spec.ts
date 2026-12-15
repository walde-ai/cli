import * as fs from 'fs';
import { createRequire } from 'module';
import * as os from 'os';
import * as path from 'path';
import { EventEmitter } from 'stream';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SystemError, UserError } from '@/cli/domain/exceptions';
import type { ProcessSpawner, SpawnProcessParams, SpawnedProcess } from '@/cli/domain/ports/out/process-spawner';
import { NodeProcessSpawner } from '@/cli/infra/adapters/out/node-process-spawner';
import { TscCloudTypeChecker } from '@/cli/infra/adapters/out/tsc-cloud-type-checker';

const TYPESCRIPT_PACKAGE_DIR = path.dirname(
  createRequire(import.meta.url).resolve('typescript/package.json'),
);

let workspaceRoot: string;

function setupCloudPackage(options: { withTypescript: boolean; withTsconfig: boolean; files?: Record<string, string> }): string {
  const cloudDir = path.join(workspaceRoot, 'dev', 'cloud');
  fs.mkdirSync(path.join(cloudDir, 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(cloudDir, 'package.json'),
    JSON.stringify({ name: 'cloud', private: true }, null, 2),
    'utf8',
  );
  if (options.withTsconfig) {
    fs.writeFileSync(
      path.join(cloudDir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          target: 'ES2020',
          module: 'CommonJS',
          lib: ['ES2020'],
          strict: true,
          skipLibCheck: true,
          noEmitOnError: true,
        },
        include: ['./src/**/*.ts'],
      }, null, 2),
      'utf8',
    );
  }
  if (options.withTypescript) {
    const nm = path.join(cloudDir, 'node_modules');
    fs.mkdirSync(nm, { recursive: true });
    fs.symlinkSync(TYPESCRIPT_PACKAGE_DIR, path.join(nm, 'typescript'), 'dir');
  }
  for (const [relativePath, content] of Object.entries(options.files ?? {})) {
    const full = path.join(cloudDir, relativePath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return cloudDir;
}

class FakeSpawnedProcess extends EventEmitter implements SpawnedProcess {
  readonly stdout = null;
  readonly stderr = null;
  readonly pid = 1;

  kill(): boolean {
    return true;
  }
}

describe('TscCloudTypeChecker', () => {
  beforeEach(() => {
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-tsc-checker-'));
  });

  afterEach(() => {
    const tsLink = path.join(workspaceRoot, 'dev', 'cloud', 'node_modules', 'typescript');
    if (fs.existsSync(tsLink)) {
      fs.rmSync(tsLink, { force: true });
    }
    fs.rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it('passes against a well-typed temporary cloud package', async () => {
    const cloudDir = setupCloudPackage({
      withTypescript: true,
      withTsconfig: true,
      files: { 'src/ok.ts': 'export const answer: number = 42;\n' },
    });

    const checker = new TscCloudTypeChecker(new NodeProcessSpawner());
    const result = await checker.check({ workspaceRoot, cloudDirectory: cloudDir });
    expect(result.passed).toBe(true);
    expect(result.output).toBe('');
  });

  it('reports type failures with workspace-relative dev/cloud/src/... paths and exits non-passing', async () => {
    const cloudDir = setupCloudPackage({
      withTypescript: true,
      withTsconfig: true,
      files: { 'src/broken.ts': 'export const count: number = "not-a-number";\n' },
    });

    const checker = new TscCloudTypeChecker(new NodeProcessSpawner());
    const result = await checker.check({ workspaceRoot, cloudDirectory: cloudDir });
    expect(result.passed).toBe(false);
    expect(result.output).toContain('dev/cloud/src/broken.ts');
    expect(result.output).toContain('TS2322');
  });

  it('fails with a UserError when typescript cannot be resolved from the cloud package', async () => {
    const cloudDir = setupCloudPackage({ withTypescript: false, withTsconfig: true });
    const checker = new TscCloudTypeChecker(new NodeProcessSpawner());

    await expect(checker.check({ workspaceRoot, cloudDirectory: cloudDir })).rejects.toThrow(UserError);
    await expect(checker.check({ workspaceRoot, cloudDirectory: cloudDir })).rejects.toThrow(
      'The cloud package has no TypeScript compiler: add typescript as a devDependency of dev/cloud and install it.',
    );
  });

  it('fails with a UserError when dev/cloud/tsconfig.json is missing', async () => {
    const cloudDir = setupCloudPackage({ withTypescript: true, withTsconfig: false });
    const checker = new TscCloudTypeChecker(new NodeProcessSpawner());

    await expect(checker.check({ workspaceRoot, cloudDirectory: cloudDir })).rejects.toThrow(UserError);
    await expect(checker.check({ workspaceRoot, cloudDirectory: cloudDir })).rejects.toThrow(
      'dev/cloud/tsconfig.json is missing: walde push type-checks the cloud code with it.',
    );
  });

  it('reports an exit status outside 0, 1, 2 as a SystemError', async () => {
    const cloudDir = setupCloudPackage({ withTypescript: true, withTsconfig: true });
    const spawner: ProcessSpawner = {
      spawn: (): SpawnedProcess => {
        const proc = new FakeSpawnedProcess();
        queueMicrotask(() => {
          proc.emit('exit', 137, null);
        });
        return proc;
      },
    };
    const checker = new TscCloudTypeChecker(spawner);

    await expect(checker.check({ workspaceRoot, cloudDirectory: cloudDir })).rejects.toThrow(SystemError);
  });

  it('spawns tsc with --watch and --preserveWatchOutput in watch mode', () => {
    const cloudDir = setupCloudPackage({ withTypescript: true, withTsconfig: true });
    const spawns: SpawnProcessParams[] = [];
    const spawner: ProcessSpawner = {
      spawn: (params): SpawnedProcess => {
        spawns.push(params);
        return new FakeSpawnedProcess();
      },
    };

    const checker = new TscCloudTypeChecker(spawner);
    checker.watch({ workspaceRoot, cloudDirectory: cloudDir });

    expect(spawns).toHaveLength(1);
    expect(spawns[0].command).toBe(process.execPath);
    expect(spawns[0].cwd).toBe(workspaceRoot);
    expect(spawns[0].args.slice(1)).toEqual([
      '-p',
      'dev/cloud/tsconfig.json',
      '--noEmit',
      '--pretty',
      'false',
      '--watch',
      '--preserveWatchOutput',
    ]);
  });
});
