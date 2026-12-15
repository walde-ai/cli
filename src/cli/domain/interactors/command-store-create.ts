import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';
import { UserError } from '@/cli/domain/exceptions';

export interface CommandStoreCreateOptions {
  /** The store's PascalCase name, with or without the `Store` suffix, e.g. "Leads" or "LeadsStore" */
  name: string;
  /** Optional explicit target path; defaults to the nearest workspace root */
  targetPath?: string;
}

const STORE_CLASS_SUFFIX = 'Store';

/**
 * Command interactor for `walde store create --name <Name>`.
 *
 * Resolves the workspace root with the nearest-workspace rule
 * `CommandApiCreate` uses and delegates the whole file operation to
 * `MakeWaldeWorkspace().store({ name, path }).scaffold().resolve()`. No file
 * logic lives in this interactor; it only derives the names it prints.
 */
export class CommandStoreCreate {
  async execute(options: CommandStoreCreateOptions): Promise<void> {
    const targetPath = await this.resolveTargetPath(options.targetPath);

    const result = await MakeWaldeWorkspace()
      .store({ name: options.name, path: targetPath })
      .scaffold()
      .resolve();

    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }

    const { kebab, className } = this.deriveNames(options.name);

    console.log(`✓ Created store '${options.name}'`);
    console.log(`  Store: dev/cloud/src/stores/${kebab}.ts`);
    console.log(`  Class: ${className}`);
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
          'Run `walde init` first or pass --target-path.'
      );
    }

    return found.rootPath;
  }

  private deriveNames(name: string): { kebab: string; className: string } {
    const stem = name.endsWith(STORE_CLASS_SUFFIX) ? name.slice(0, -STORE_CLASS_SUFFIX.length) : name;
    const kebab = stem
      .replace(/([A-Z])/g, (match, char, offset) => (offset === 0 ? char.toLowerCase() : `-${char.toLowerCase()}`))
      .replace(/^-/, '');
    const className = `${kebab
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join('')}${STORE_CLASS_SUFFIX}`;
    return { kebab, className };
  }
}
