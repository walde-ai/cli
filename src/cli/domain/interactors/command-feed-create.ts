import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace, type ScaffoldFeedAudience } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IFeedPresenter } from '@/cli/domain/ports/presenters/i-feed-presenter';

export interface CommandFeedCreateOptions {
  /** The feed's PascalCase class name. */
  name: string;
  /** Whether everyone may listen. Exactly one of `public` and `pool` is given. */
  public?: boolean;
  /** The user pool whose signed-in users may listen. */
  pool?: string;
  /** The names of the feed's parameters. */
  param: readonly string[];
  /** Optional explicit project root; defaults to the nearest workspace root. */
  targetPath?: string;
}

/**
 * `walde feed create --name <Name> (--public | --pool <name>) [--param
 * <name>...]`: asks who may listen instead of choosing, and delegates the
 * file and the registries to `MakeWaldeWorkspace().feed(...).scaffold()`.
 */
export class CommandFeedCreate {
  constructor(private readonly presenter: IFeedPresenter) {}

  async execute(options: CommandFeedCreateOptions): Promise<void> {
    const audience = this.audienceOf(options);
    const targetPath = await this.resolveTargetPath(options.targetPath);
    const result = await MakeWaldeWorkspace()
      .feed({ name: options.name, path: targetPath, audience, params: options.param })
      .scaffold()
      .resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    const created = result.unwrap();
    this.presenter.presentFeedCreated({ name: options.name, fileName: created.fileName, className: created.className });
  }

  private audienceOf(options: CommandFeedCreateOptions): ScaffoldFeedAudience {
    if ((options.public === true) === (options.pool !== undefined)) {
      throw new UserError('Say who may listen: pass --public, or --pool <name> for the signed-in users of a pool.');
    }
    return options.pool === undefined ? { kind: 'public' } : { kind: 'pool', name: options.pool };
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
