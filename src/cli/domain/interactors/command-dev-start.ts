import * as path from 'path';
import { createRequire } from 'module';
import { readFile } from 'fs/promises';
import { Readable } from 'stream';

import { MakeWaldeWorkspace } from '@walde.ai/sdk';
import { UserError } from '@/cli/domain/exceptions';
import { CheckCloudCode, CloudCodeCheckError } from '@/cli/domain/interactors/check-cloud-code';
import { gitignoreStoreWarning } from '@/cli/domain/interactors/gitignore-store-warning';
import { LocalSiteAddress, viteAddressOf } from '@/cli/domain/interactors/local-site-address';
import { viteProxyWarning } from '@/cli/domain/interactors/vite-proxy-warning';
import {
  checkEnvLocalGitTracked,
  checkEnvLocalPermissions,
  gitignoreEnvLocalWarning,
  resolveLocalEnvFilePath,
} from '@/cli/domain/interactors/local-env-file-checks';
import type { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';
import { ProcessSpawner, SpawnedProcess } from '@/cli/domain/ports/out/process-spawner';
import { WorkspaceRootResolver } from '@/cli/domain/ports/out/workspace-root-resolver';

export interface CommandDevStartOptions {
  path?: string;
}

type ProcessName = 'api' | 'ui';

const GITIGNORE_FILE_NAME = '.gitignore';

interface ProcessState {
  process: SpawnedProcess;
  exited: boolean;
}

/** What happens to each line of a process beside being printed with its prefix. */
interface LineHandling {
  /** Which lines are printed; null prints all. */
  readonly filter: ((line: string) => boolean) | null;
  readonly onLine: ((line: string) => void) | null;
}

const EVERY_LINE: LineHandling = { filter: null, onLine: null };

const WATCH_STARTING_PATTERN = /Starting compilation in watch mode/i;
const WATCH_CHANGE_PATTERN = /File change detected\./i;
const WATCH_ZERO_ERRORS_PATTERN = /\bFound 0 errors\b/i;

/**
 * Filter applied to the background `tsc --watch` output under `walde dev`.
 * Drops blank lines and watch status chatter ("Starting compilation",
 * "File change detected", "Found 0 errors") while preserving every compiler
 * error line and every nonzero `Found N errors` summary line.
 */
export function shouldEmitCloudWatchLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (WATCH_STARTING_PATTERN.test(trimmed)) {
    return false;
  }
  if (WATCH_CHANGE_PATTERN.test(trimmed)) {
    return false;
  }
  if (WATCH_ZERO_ERRORS_PATTERN.test(trimmed)) {
    return false;
  }
  return true;
}

export class CommandDevStart {
  private readonly checkCloudCode: CheckCloudCode;

  constructor(
    private readonly workspaceRootResolver: WorkspaceRootResolver,
    private readonly processSpawner: ProcessSpawner,
    private readonly cloudTypeChecker: ICloudTypeChecker,
  ) {
    this.checkCloudCode = new CheckCloudCode(cloudTypeChecker);
  }

  async execute(options: CommandDevStartOptions): Promise<void> {
    const startPath = options.path ? path.resolve(options.path) : process.cwd();
    const workspace = await this.workspaceRootResolver.findWorkspaceWithRoot(startPath);

    if (!workspace) {
      throw new UserError(
        'No walde.json found in current directory or any parent directory. ' +
          'Run `walde init` first or pass --path.'
      );
    }

    const workspaceRoot = workspace.rootPath;
    const tasksDirectory = path.resolve(workspaceRoot, 'dev/cloud/src/tasks');
    const apisDirectory = path.resolve(workspaceRoot, 'dev/cloud/src/apis');
    const storesDirectory = path.resolve(workspaceRoot, 'dev/cloud/src/stores');
    const userPoolsDirectory = path.resolve(workspaceRoot, 'dev/cloud/src/user-pools');
    // The local store and user pool data under `dev/cloud/.walde`,
    // which the project's `.gitignore` must keep out of the repository.
    const localStoreRoot = path.resolve(workspaceRoot, 'dev/cloud/.walde/stores');
    const localUserPoolRoot = path.resolve(workspaceRoot, 'dev/cloud/.walde/user-pools');
    const environmentFile = resolveLocalEnvFilePath(workspaceRoot);
    const devCloudDirectory = path.resolve(workspaceRoot, 'dev/cloud');
    const uiDirectory = path.resolve(workspaceRoot, workspace.config.ui.workingDirectory);

    const syncedPools = await this.syncUserPoolRegistries(workspaceRoot);
    await this.syncFilesRegistries(workspaceRoot);
    await this.syncCaseCategoriesRegistry(workspaceRoot);
    const syncedFeeds = await this.syncFeedsRegistries(workspaceRoot);

    await this.runInitialCloudCheck(workspaceRoot, devCloudDirectory);

    const sdkDevServerPath = this.resolveSdkDevServerPath(devCloudDirectory);

    await this.warnWhenLocalFilesAreNotProtected(workspaceRoot, environmentFile, uiDirectory, syncedPools.length > 0 || syncedFeeds.length > 0);

    const siteAddress = new LocalSiteAddress(devCloudDirectory);
    siteAddress.clear();

    const apiProcess = this.processSpawner.spawn({
      command: 'npx',
      args: [
        '--prefix',
        devCloudDirectory,
        'tsx',
        '--watch',
        sdkDevServerPath,
        '--',
        '--tasks-dir',
        tasksDirectory,
        '--tasks-dir',
        apisDirectory,
        '--stores-dir',
        storesDirectory,
        '--local-store-root',
        localStoreRoot,
        '--user-pools-dir',
        userPoolsDirectory,
        '--local-user-pool-root',
        localUserPoolRoot,
        '--env-file',
        environmentFile,
      ],
      cwd: workspaceRoot,
    });

    const uiProcess = this.processSpawner.spawn({
      command: 'npm',
      args: ['run', 'dev'],
      cwd: uiDirectory,
    });

    const watcherProcess = this.cloudTypeChecker.watch({
      workspaceRoot,
      cloudDirectory: devCloudDirectory,
    });

    this.pipePrefixedOutput(apiProcess.stdout, '[api] ', EVERY_LINE);
    this.pipePrefixedOutput(apiProcess.stderr, '[api] ', EVERY_LINE);
    this.pipePrefixedOutput(uiProcess.stdout, '[ui] ', { ...EVERY_LINE, onLine: (line) => this.keepSiteAddress(siteAddress, line) });
    this.pipePrefixedOutput(uiProcess.stderr, '[ui] ', EVERY_LINE);
    this.pipePrefixedOutput(watcherProcess.stdout, '[api] ', { ...EVERY_LINE, filter: shouldEmitCloudWatchLine });
    this.pipePrefixedOutput(watcherProcess.stderr, '[api] ', { ...EVERY_LINE, filter: shouldEmitCloudWatchLine });

    await this.waitForCompletion(
      { process: apiProcess, exited: false },
      { process: uiProcess, exited: false },
      { process: watcherProcess, exited: false },
    );
  }

  /** Saves the address that Vite prints, for the tasks. */
  private keepSiteAddress(siteAddress: LocalSiteAddress, line: string): void {
    const address = viteAddressOf(line);
    if (address === null) {
      return;
    }
    try {
      siteAddress.write(address);
    } catch (error) {
      console.warn(`The tasks do not learn the address ${address}, because it could not be saved: ${(error as Error).message}`);
    }
  }

  private async syncUserPoolRegistries(workspaceRoot: string) {
    const result = await MakeWaldeWorkspace().userPools({ path: workspaceRoot }).sync().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr().message);
    }
    return result.unwrap();
  }

  /** Keep the registries `walde.files('<name>')` is typed from in step with dev/cloud/src/files. */
  private async syncFilesRegistries(workspaceRoot: string): Promise<void> {
    const result = await MakeWaldeWorkspace().fileStores({ path: workspaceRoot }).sync().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr().message);
    }
  }

  /** Keep the registry that `this.context.case.setCategory` is typed from in step with dev/cloud/src/cases. */
  private async syncCaseCategoriesRegistry(workspaceRoot: string): Promise<void> {
    const result = await MakeWaldeWorkspace().caseCategories({ path: workspaceRoot }).sync().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr().message);
    }
  }

  /** Keep the registries `walde.feed('<name>')` is typed from in step with dev/cloud/src/feeds. */
  private async syncFeedsRegistries(workspaceRoot: string) {
    const result = await MakeWaldeWorkspace().feeds({ path: workspaceRoot }).sync().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr().message);
    }
    return result.unwrap();
  }

  private async runInitialCloudCheck(workspaceRoot: string, devCloudDirectory: string): Promise<void> {
    try {
      await this.checkCloudCode.execute({ workspaceRoot, cloudDirectory: devCloudDirectory });
    } catch (error) {
      if (error instanceof CloudCodeCheckError) {
        for (const line of error.detailLines) {
          process.stdout.write(`[api] ${line}\n`);
        }
        if (error.kind === 'typecheck') {
          throw new UserError(
            '[api] the cloud code does not type-check; fix the errors above and run walde dev again.',
          );
        }
        throw new UserError(
          '[api] the cloud code still uses the store access the SDK removed; fix the lines above and run walde dev again.',
        );
      }
      if (error instanceof UserError) {
        for (const line of error.message.split(/\r?\n/)) {
          process.stdout.write(`[api] ${line}\n`);
        }
        throw new UserError(
          '[api] the cloud code does not type-check; fix the errors above and run walde dev again.',
        );
      }
      throw error;
    }
  }

  /**
   * Read the workspace `.gitignore` before the servers start and print one
   * warning when no line of it ignores the local store data. The project
   * template ships with the line; a repository created before it, or one
   * whose `.gitignore` was rewritten, would otherwise commit every local
   * document.
   */
  private async warnWhenLocalFilesAreNotProtected(
    workspaceRoot: string,
    environmentFile: string,
    uiDirectory: string,
    readsManifests: boolean,
  ): Promise<void> {
    const gitignoreContent = await this.readOptionalFile(path.join(workspaceRoot, GITIGNORE_FILE_NAME));
    const storeWarning = gitignoreStoreWarning(gitignoreContent);
    if (storeWarning !== null) {
      console.warn(storeWarning);
    }
    const envIgnoreWarning = gitignoreEnvLocalWarning(gitignoreContent);
    if (envIgnoreWarning !== null) {
      console.warn(envIgnoreWarning);
    }
    const permsWarning = await checkEnvLocalPermissions(environmentFile);
    if (permsWarning !== null) {
      console.warn(permsWarning);
    }
    const trackedWarning = checkEnvLocalGitTracked(workspaceRoot);
    if (trackedWarning !== null) {
      console.warn(trackedWarning);
    }
    if (readsManifests) {
      const viteConfigContent = await this.readOptionalFile(path.join(uiDirectory, 'vite.config.ts'));
      const proxyWarning = viteProxyWarning(viteConfigContent);
      if (proxyWarning !== null) {
        console.warn(proxyWarning);
      }
    }
  }

  private async readOptionalFile(filePath: string): Promise<string | null> {
    try {
      return await readFile(filePath, 'utf-8');
    } catch (error) {
      if ((error as { code?: unknown }).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  private resolveSdkDevServerPath(devCloudDirectory: string): string {
    const requireFromWorkspace = createRequire(path.join(devCloudDirectory, 'package.json'));
    return requireFromWorkspace.resolve('@walde.ai/sdk/bin/dev-server');
  }

  private pipePrefixedOutput(
    stream: Readable | null,
    prefix: string,
    { filter, onLine }: LineHandling,
  ): void {
    if (!stream) {
      return;
    }

    let buffer = '';
    const emitLine = (line: string): void => {
      onLine?.(line);
      if (filter !== null && !filter(line)) {
        return;
      }
      process.stdout.write(`${prefix}${line}\n`);
    };

    stream.on('data', (chunk: Buffer | string) => {
      buffer += chunk.toString();
      const parts = buffer.split(/\r?\n/);
      buffer = parts.pop() ?? '';

      for (const line of parts) {
        emitLine(line);
      }
    });

    stream.on('end', () => {
      if (buffer.length > 0) {
        emitLine(buffer);
      }
    });
  }

  private waitForCompletion(
    apiState: ProcessState,
    uiState: ProcessState,
    watcherState: ProcessState,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let shuttingDown = false;
      let finalError: Error | undefined;
      let settled = false;

      const maybeFinish = (): void => {
        if (!apiState.exited || !uiState.exited) {
          return;
        }
        if (settled) {
          return;
        }
        settled = true;
        cleanupProcessListeners();
        if (finalError) {
          reject(finalError);
        } else {
          resolve();
        }
      };

      const terminateProcess = (state: ProcessState): void => {
        if (state.exited) {
          return;
        }
        state.process.kill('SIGTERM');
      };

      const onSignal = (): void => {
        if (shuttingDown) {
          return;
        }
        shuttingDown = true;
        terminateProcess(apiState);
        terminateProcess(uiState);
        terminateProcess(watcherState);
      };

      const onProcessExit = (
        name: ProcessName,
        state: ProcessState,
        otherState: ProcessState,
        code: number | null,
        signal: NodeJS.Signals | null
      ): void => {
        state.exited = true;

        if (!shuttingDown) {
          shuttingDown = true;
          terminateProcess(otherState);
          terminateProcess(watcherState);

          if (code !== 0) {
            const renderedCode = code === null ? `signal ${signal ?? 'unknown'}` : `code ${code}`;
            finalError = new UserError(`[${name}] process exited unexpectedly with ${renderedCode}`);
          }
        }

        maybeFinish();
      };

      const onApiError = (error: Error): void => {
        if (!finalError) {
          finalError = error;
        }
        apiState.exited = true;
        shuttingDown = true;
        terminateProcess(uiState);
        terminateProcess(watcherState);
        maybeFinish();
      };

      const onUiError = (error: Error): void => {
        if (!finalError) {
          finalError = error;
        }
        uiState.exited = true;
        shuttingDown = true;
        terminateProcess(apiState);
        terminateProcess(watcherState);
        maybeFinish();
      };

      // The type-check watcher never stops the session: its exit or error is
      // recorded only so shutdown does not signal an already-exited child.
      const onWatcherDone = (): void => {
        watcherState.exited = true;
      };

      const onApiExit = (code: number | null, signal: NodeJS.Signals | null): void => {
        onProcessExit('api', apiState, uiState, code, signal);
      };

      const onUiExit = (code: number | null, signal: NodeJS.Signals | null): void => {
        onProcessExit('ui', uiState, apiState, code, signal);
      };

      const onSigInt = (): void => {
        onSignal();
      };

      const onSigTerm = (): void => {
        onSignal();
      };

      process.on('SIGINT', onSigInt);
      process.on('SIGTERM', onSigTerm);
      apiState.process.on('error', onApiError);
      apiState.process.on('exit', onApiExit);
      uiState.process.on('error', onUiError);
      uiState.process.on('exit', onUiExit);
      watcherState.process.on('error', onWatcherDone);
      watcherState.process.on('exit', onWatcherDone);

      const cleanupProcessListeners = (): void => {
        process.removeListener('SIGINT', onSigInt);
        process.removeListener('SIGTERM', onSigTerm);
      };
    });
  }
}
