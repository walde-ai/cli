import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IToolPresenter } from '@/cli/domain/ports/presenters/i-tool-presenter';

export interface CommandToolCreateOptions {
  /** The tool's PascalCase class name. */
  name: string;
  /** Optional explicit project root; defaults to the nearest workspace root. */
  targetPath?: string;
}

/** `walde tool create --name <Name>`: writes the tool file through `MakeWaldeWorkspace().tool({ name, path }).scaffold()`. */
export class CommandToolCreate {
  constructor(private readonly presenter: IToolPresenter) {}

  async execute(options: CommandToolCreateOptions): Promise<void> {
    const targetPath = await this.resolveTargetPath(options.targetPath);
    const result = await MakeWaldeWorkspace().tool({ name: options.name, path: targetPath }).scaffold().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    this.presenter.presentToolCreated({ name: options.name, ...result.unwrap() });
  }

  private async resolveTargetPath(explicitPath?: string): Promise<string> {
    if (explicitPath) {
      return path.resolve(explicitPath);
    }
    const found = await new FileWorkspaceConfigRepo().findWorkspaceWithRoot();
    if (!found) {
      throw new UserError('No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.');
    }
    return found.rootPath;
  }
}
