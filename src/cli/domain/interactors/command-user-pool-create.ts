import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';
import { UserError } from '@/cli/domain/exceptions';

export interface CommandUserPoolCreateOptions {
  /** The pool's PascalCase name, with or without the `UserPool` suffix (`Users` or `UsersUserPool`). */
  readonly name: string;
  /** Whether `--default` was passed (writes `static readonly default = true`). */
  readonly default: boolean;
  /** Optional explicit target path; defaults to the nearest workspace root. */
  readonly targetPath?: string;
}

/**
 * Command interactor for `walde user-pool create --name <Name> [--default]`.
 *
 * Resolves the workspace root with the nearest-workspace rule and delegates
 * all file and registry writes to
 * `MakeWaldeWorkspace().userPool({ name, path, default }).scaffold().resolve()`.
 */
export class CommandUserPoolCreate {
  async execute(options: CommandUserPoolCreateOptions): Promise<void> {
    const targetPath = await this.resolveTargetPath(options.targetPath);

    const result = await MakeWaldeWorkspace()
      .userPool({ name: options.name, path: targetPath, default: options.default })
      .scaffold()
      .resolve();

    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }

    const scaffolded = result.unwrap();
    console.log(`Created user pool '${options.name}'`);
    console.log(`  User pool: ${scaffolded.fileName}`);
    console.log(`  Class: ${scaffolded.className}`);

    // With presets, the pools of the registries are known only by evaluating
    // the preset modules, which the scaffold leaves to the registry sync.
    if (!scaffolded.registriesWritten) {
      const synced = await MakeWaldeWorkspace().userPools({ path: targetPath }).sync().resolve();
      if (synced.isErr()) {
        console.log(
          `The user pool registries were not refreshed: ${synced.unwrapErr().message} walde dev and walde push refresh them once the project reads cleanly.`,
        );
      }
    }

    // The rule (exactly one pool declares the default once there are two or
    // more) is stated only when the workspace now breaks it.
    const otherDefaults = scaffolded.defaultPoolFiles;
    if (options.default && otherDefaults.length > 0) {
      console.log(
        `Exactly one user pool may set 'static readonly default = true'; remove it from ${otherDefaults.join(', ')} or from the new pool file.`,
      );
    } else if (!options.default && scaffolded.otherPoolFiles.length > 0 && otherDefaults.length !== 1) {
      const allFiles = [scaffolded.fileName, ...scaffolded.otherPoolFiles].sort().join(', ');
      const found = otherDefaults.length === 0
        ? 'none does yet'
        : `${otherDefaults.length} do (${otherDefaults.join(', ')})`;
      console.log(
        `With two or more user pools, exactly one sets 'static readonly default = true', and ${found}; walde dev and walde push stop until exactly one does. Pool files: ${allFiles}.`,
      );
    }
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
