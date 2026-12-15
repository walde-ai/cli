import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace, TaskKind } from '@walde.ai/sdk';
import { UserError } from '@/cli/domain/exceptions';

const SUPPORTED_TASK_KINDS: readonly TaskKind[] = Object.freeze(['api'] as const);

export interface CommandTaskCreateOptions {
  /** PascalCase class name for the task (e.g. "ContactForm") */
  name: string;
  /** Task kind; only `api` is supported today */
  kind: string;
  /** Optional explicit target path; defaults to the nearest workspace root */
  targetPath?: string;
}

/**
 * Command interactor for `walde task create --name <Name> --kind <kind>`.
 *
 * Validates that `--kind` is supported today (`api`), resolves the workspace
 * root from the nearest `walde.json`, and delegates scaffolding to
 * `MakeWaldeWorkspace().task({ name, kind, targetPath }).scaffold().resolve()`.
 */
export class CommandTaskCreate {
  async execute(options: CommandTaskCreateOptions): Promise<void> {
    if (!(SUPPORTED_TASK_KINDS as readonly string[]).includes(options.kind)) {
      throw new UserError(
        `Unsupported task kind '${options.kind}'. Supported kinds: ${SUPPORTED_TASK_KINDS.join(', ')}.`,
      );
    }

    const kind = options.kind as TaskKind;
    const targetPath = await this.resolveTargetPath(options.targetPath);

    const result = await MakeWaldeWorkspace()
      .task({ name: options.name, kind, targetPath })
      .scaffold()
      .resolve();

    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }

    const created = result.unwrap();
    console.log(`Created task '${created.className}' (kind: ${kind})`);
    console.log(`  Task:      dev/cloud/src/${created.directory}/${created.kebab}.ts`);
    console.log(`  Contracts: dev/cloud/src/contracts/${created.kebab}.ts`);
    console.log(`  Registry updated with key: ${created.camel}`);
  }

  private async resolveTargetPath(explicitPath?: string): Promise<string> {
    if (explicitPath) {
      return path.resolve(explicitPath);
    }

    const repo = new FileWorkspaceConfigRepo();
    const found = await repo.findWorkspaceWithRoot();

    if (!found) {
      throw new UserError(
        'No walde.json found in current directory or any parent directory. ' +
          'Run `walde init` first or pass --target-path.',
      );
    }

    return found.rootPath;
  }
}
