import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IChartPresenter } from '@/cli/domain/ports/presenters/i-chart-presenter';

export interface CommandChartCreateOptions {
  /** The chart's name, which is its file's name: `italian-gaap`. */
  name: string;
  /** Optional explicit project root; defaults to the nearest workspace root. */
  targetPath?: string;
}

/**
 * `walde chart create <name>`: scaffolds `dev/cloud/src/charts/<name>.ts`
 * through `MakeWaldeWorkspace().chart({ name, path }).scaffold()`, which
 * owns every file rule. The chart reaches the platform on the next push.
 */
export class CommandChartCreate {
  constructor(private readonly presenter: IChartPresenter) {}

  async execute(options: CommandChartCreateOptions): Promise<void> {
    const targetPath = await this.resolveTargetPath(options.targetPath);
    const result = await MakeWaldeWorkspace().chart({ name: options.name, path: targetPath }).scaffold().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    this.presenter.presentChartCreated({ name: options.name, relativePath: `dev/cloud/src/charts/${options.name}.ts` });
  }

  private async resolveTargetPath(explicitPath?: string): Promise<string> {
    if (explicitPath) {
      return path.resolve(explicitPath);
    }
    const found = await new FileWorkspaceConfigRepo().findWorkspaceWithRoot();
    if (!found) {
      throw new UserError(
        'No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.',
      );
    }
    return found.rootPath;
  }
}
