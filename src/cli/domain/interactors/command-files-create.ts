import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IFilesPresenter } from '@/cli/domain/ports/presenters/i-files-presenter';

export interface CommandFilesCreateOptions {
  /** The store's PascalCase name, with or without the `Files` suffix. */
  name: string;
  /** Whether the store is public. */
  public?: boolean;
  /** The content types the store accepts; at least one for a public store. */
  accept?: readonly string[];
  /** Optional explicit project root; defaults to the nearest workspace root. */
  targetPath?: string;
}

/**
 * `walde files create --name <Name> [--public] [--accept <type>...]`:
 * resolves the workspace root as every cloud code command does and
 * delegates the file and the registries to
 * `MakeWaldeWorkspace().files({ name, path, access, accept }).scaffold()`.
 */
export class CommandFilesCreate {
  constructor(private readonly presenter: IFilesPresenter) {}

  async execute(options: CommandFilesCreateOptions): Promise<void> {
    const targetPath = await this.resolveTargetPath(options.targetPath);
    const result = await MakeWaldeWorkspace()
      .files({
        name: options.name,
        path: targetPath,
        access: options.public === true ? 'public' : 'private',
        accept: options.accept ?? [],
      })
      .scaffold()
      .resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    const created = result.unwrap();
    this.presenter.presentFilesCreated({ name: options.name, fileName: created.fileName, className: created.className });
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
