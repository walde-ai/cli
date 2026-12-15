import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';
import { UserError } from '@/cli/domain/exceptions';

export interface CommandApiCreateOptions {
  /** PascalCase class name, e.g. "MyApi" */
  name: string;
  /** Optional explicit target path; defaults to the nearest workspace root */
  targetPath?: string;
}

/**
 * Legacy command interactor for `walde api create --name <Name>`.
 *
 * Delegates to `MakeWaldeWorkspace().scaffoldApi(...)` (which delegates to
 * `ScaffoldTask` with smart directory selection: writes to `dev/cloud/src/apis/`
 * when `apis/` exists and `tasks/` does not, otherwise `dev/cloud/src/tasks/`).
 */
export class CommandApiCreate {
  async execute(options: CommandApiCreateOptions): Promise<void> {
    const targetPath = await this.resolveTargetPath(options.targetPath);

    const result = await MakeWaldeWorkspace()
      .scaffoldApi({ name: options.name, targetPath })
      .resolve();

    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }

    const created = result.unwrap();
    console.log(`✓ Created API '${created.className}'`);
    console.log(`  Handler:   dev/cloud/src/${created.directory}/${created.kebab}.ts`);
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
