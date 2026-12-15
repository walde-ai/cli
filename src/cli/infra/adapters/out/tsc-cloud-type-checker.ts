import { existsSync } from 'fs';
import { createRequire } from 'module';
import * as path from 'path';

import { SystemError, UserError } from '@/cli/domain/exceptions';
import type {
  CloudTypeCheckInput,
  CloudTypeCheckResult,
  ICloudTypeChecker,
} from '@/cli/domain/ports/out/cloud-type-checker';
import type { ProcessSpawner, SpawnedProcess } from '@/cli/domain/ports/out/process-spawner';

interface ResolvedTscInvocation {
  readonly tscBinPath: string;
  readonly tsconfigArg: string;
}

function toPosixPath(filePath: string): string {
  return filePath.split(path.sep).join('/');
}

/**
 * Runs the cloud package's own `typescript` compiler using the executing Node
 * binary (`process.execPath`), with the workspace root as `cwd` so compiler
 * diagnostics print workspace-relative paths (`dev/cloud/src/...`).
 */
export class TscCloudTypeChecker implements ICloudTypeChecker {
  constructor(private readonly processSpawner: ProcessSpawner) {}

  async check(input: CloudTypeCheckInput): Promise<CloudTypeCheckResult> {
    const resolved = this.resolveInvocation(input);
    const child = this.processSpawner.spawn({
      command: process.execPath,
      args: [resolved.tscBinPath, '-p', resolved.tsconfigArg, '--noEmit', '--pretty', 'false'],
      cwd: input.workspaceRoot,
    });

    return await new Promise<CloudTypeCheckResult>((resolve, reject): void => {
      let output = '';

      child.stdout?.on('data', (chunk: Buffer | string): void => {
        output += chunk.toString();
      });
      child.stderr?.on('data', (chunk: Buffer | string): void => {
        output += chunk.toString();
      });

      child.on('error', (error: Error): void => {
        reject(new SystemError(`Failed to start TypeScript compiler: ${error.message}`));
      });

      child.on('exit', (code: number | null, signal: NodeJS.Signals | null): void => {
        const trimmed = output.trimEnd();
        if (code === 0) {
          resolve({ passed: true, output: trimmed });
          return;
        }
        if (code === 1 || code === 2) {
          resolve({ passed: false, output: trimmed });
          return;
        }
        const status = code === null ? `signal ${signal ?? 'unknown'}` : `exit code ${code}`;
        const suffix = trimmed.length > 0 ? `\n${trimmed}` : '';
        reject(new SystemError(`TypeScript compiler failed unexpectedly (${status}).${suffix}`));
      });
    });
  }

  watch(input: CloudTypeCheckInput): SpawnedProcess {
    const resolved = this.resolveInvocation(input);
    return this.processSpawner.spawn({
      command: process.execPath,
      args: [
        resolved.tscBinPath,
        '-p',
        resolved.tsconfigArg,
        '--noEmit',
        '--pretty',
        'false',
        '--watch',
        '--preserveWatchOutput',
      ],
      cwd: input.workspaceRoot,
    });
  }

  private resolveInvocation(input: CloudTypeCheckInput): ResolvedTscInvocation {
    const tsconfigAbsolute = path.join(input.cloudDirectory, 'tsconfig.json');
    const relativeTsconfig = toPosixPath(path.relative(input.workspaceRoot, tsconfigAbsolute));
    if (!existsSync(tsconfigAbsolute)) {
      throw new UserError(
        `${relativeTsconfig} is missing: walde push type-checks the cloud code with it.`,
      );
    }

    const packageJsonPath = path.join(input.cloudDirectory, 'package.json');
    let tscBinPath: string;
    try {
      const requireFromCloud = createRequire(packageJsonPath);
      tscBinPath = requireFromCloud.resolve('typescript/bin/tsc');
    } catch {
      throw new UserError(
        'The cloud package has no TypeScript compiler: add typescript as a devDependency of dev/cloud and install it.',
      );
    }

    return {
      tscBinPath,
      tsconfigArg: relativeTsconfig,
    };
  }
}
