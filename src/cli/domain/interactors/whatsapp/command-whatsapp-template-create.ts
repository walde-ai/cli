import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IWhatsAppPresenter } from '@/cli/domain/ports/presenters/i-whatsapp-presenter';

/** `walde whatsapp template create <name>`: writes the class, whose text the author still writes. */
export class CommandWhatsAppTemplateCreate {
  constructor(private readonly presenter: Pick<IWhatsAppPresenter, 'presentTemplateCreated'>) {}

  async execute({ name, targetPath }: { readonly name: string; readonly targetPath?: string }): Promise<void> {
    const result = await MakeWaldeWorkspace().whatsappTemplate({ name, path: await this.rootOf(targetPath) }).scaffold().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    this.presenter.presentTemplateCreated(result.unwrap().fileName);
  }

  private async rootOf(targetPath: string | undefined): Promise<string> {
    if (targetPath !== undefined) {
      return path.resolve(targetPath);
    }
    const found = await new FileWorkspaceConfigRepo().findWorkspaceWithRoot();
    if (!found) {
      throw new UserError('No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.');
    }
    return found.rootPath;
  }
}
