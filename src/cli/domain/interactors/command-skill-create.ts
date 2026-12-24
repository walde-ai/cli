import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ISkillPresenter } from '@/cli/domain/ports/presenters/i-skill-presenter';

export interface CommandSkillCreateOptions {
  /** The skill's PascalCase class name. */
  name: string;
  /** Optional explicit project root; defaults to the nearest workspace root. */
  targetPath?: string;
}

/** `walde skill create --name <Name>`: writes the class and its `SKILL.md` through `MakeWaldeWorkspace().skill({ name, path }).scaffold()`. */
export class CommandSkillCreate {
  constructor(private readonly presenter: ISkillPresenter) {}

  async execute(options: CommandSkillCreateOptions): Promise<void> {
    const targetPath = await this.resolveTargetPath(options.targetPath);
    const result = await MakeWaldeWorkspace().skill({ name: options.name, path: targetPath }).scaffold().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    this.presenter.presentSkillCreated({ name: options.name, ...result.unwrap() });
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
