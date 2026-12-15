import type { SpawnedProcess } from './process-spawner';

export interface CloudTypeCheckInput {
  /** Absolute path to the workspace root (cwd for tsc so paths print as dev/cloud/src/...). */
  readonly workspaceRoot: string;
  /** Absolute path to the cloud package directory (contains package.json and tsconfig.json). */
  readonly cloudDirectory: string;
}

export interface CloudTypeCheckResult {
  readonly passed: boolean;
  readonly output: string;
}

/**
 * Output port for running the cloud package's own TypeScript compiler on
 * `dev/cloud` — once before deploy/dev start, and in watch mode while
 * `walde dev` is running.
 */
export interface ICloudTypeChecker {
  check(input: CloudTypeCheckInput): Promise<CloudTypeCheckResult>;
  watch(input: CloudTypeCheckInput): SpawnedProcess;
}
