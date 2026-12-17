import { MakeWaldeWorkspace, type LegacyStoreAccessFinding } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';

export const LEGACY_STORE_ACCESS_HEADER =
  'The cloud code still uses the store access the SDK removed. Fix these lines and run the command again:';

export const CLOUD_TYPECHECK_PUSH_FAILURE_HEADER =
  'The cloud code does not type-check, so nothing was deployed.';

/**
 * Printed after the compiler output when it fails to resolve a Node.js
 * built-in: a cloud package without `@types/node` (any scaffold older than
 * the one `walde init` writes today) cannot import `node:crypto` or name
 * `Buffer`, although the task runtime provides them.
 */
export const NODE_TYPES_HINT =
  'Node.js built-ins need their type declarations: run `npm install --save-dev @types/node@22` in dev/cloud.';

const MISSING_NODE_TYPES_PATTERN =
  /Cannot find module '(node:[^']+|fs|path|crypto|os|url|util|stream|http|https|zlib|child_process|buffer|events)'|Cannot find name '(process|Buffer|require|__dirname|__filename|NodeJS)'/;

export type CloudCodeCheckFailureKind = 'legacy' | 'typecheck';

/**
 * Typed `UserError` raised by `CheckCloudCode` when either the legacy scan
 * finds removed store-access syntax or the TypeScript compiler reports errors.
 * Carries the structured lines so `CommandPush`/`CommandCloudApiPush` display
 * the formatted push error directly while `CommandDevStart` can prefix each
 * line with `[api] `.
 */
export class CloudCodeCheckError extends UserError {
  constructor(
    message: string,
    public readonly kind: CloudCodeCheckFailureKind,
    public readonly detailLines: readonly string[],
  ) {
    super(message);
  }
}

export interface CheckCloudCodeInput {
  readonly workspaceRoot: string;
  readonly cloudDirectory: string;
}

function formatLegacyFindings(findings: readonly LegacyStoreAccessFinding[]): string[] {
  return findings.map((finding): string => `${finding.filePath}:${finding.line}: ${finding.instruction}`);
}

/**
 * Shared pre-deploy and dev-start check over `dev/cloud`:
 * 1. Scans `.ts` files under `dev/cloud/src` for removed store-access syntax
 *    without evaluating user modules so developers read actionable rewrite
 *    instructions before seeing missing-export compiler noise.
 * 2. Runs the cloud package's own TypeScript compiler (`--noEmit`).
 */
export class CheckCloudCode {
  constructor(private readonly typeChecker: ICloudTypeChecker) {}

  async execute(input: CheckCloudCodeInput): Promise<void> {
    const legacyResult = await MakeWaldeWorkspace()
      .cloud({ path: input.workspaceRoot })
      .legacyAccess()
      .resolve();

    if (legacyResult.isErr()) {
      throw new UserError(legacyResult.unwrapErr());
    }

    const findings = legacyResult.unwrap();
    if (findings.length > 0) {
      const findingLines = formatLegacyFindings(findings);
      const message = [
        LEGACY_STORE_ACCESS_HEADER,
        ...findingLines.map((line): string => `  ${line}`),
        'Nothing was deployed.',
      ].join('\n');
      throw new CloudCodeCheckError(message, 'legacy', [LEGACY_STORE_ACCESS_HEADER, ...findingLines]);
    }

    const typeCheck = await this.typeChecker.check({
      workspaceRoot: input.workspaceRoot,
      cloudDirectory: input.cloudDirectory,
    });

    if (!typeCheck.passed) {
      const rawLines = typeCheck.output
        .split(/\r?\n/)
        .filter((line): boolean => line.trim().length > 0);
      if (rawLines.some((line): boolean => MISSING_NODE_TYPES_PATTERN.test(line))) {
        rawLines.push(NODE_TYPES_HINT);
      }
      const indented = rawLines.map((line): string => `  ${line}`).join('\n');
      const message = indented.length > 0
        ? `${CLOUD_TYPECHECK_PUSH_FAILURE_HEADER}\n${indented}`
        : CLOUD_TYPECHECK_PUSH_FAILURE_HEADER;
      throw new CloudCodeCheckError(message, 'typecheck', rawLines);
    }
  }
}
