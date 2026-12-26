import { WaldeLocalError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { contentTypeOfFile } from '@/cli/domain/interactors/files-command-context';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';
import { printableText } from '@/cli/domain/utils/terminal-text';

import type { CaseCommand, OneCaseOptions } from './case-command';

export interface CommandCaseFileAddOptions extends OneCaseOptions {
  readonly path: string;
  readonly contentType?: string;
}

/** `walde case file add`: attaches a file of the disk. */
export class CommandCaseFileAdd {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ path, contentType: given, ...options }: CommandCaseFileAddOptions): Promise<void> {
    const contentType = given ?? contentTypeOfFile(path);
    if (contentType === null) {
      throw new UserError(`Cannot tell the content type of '${printableText(path)}'; pass --content-type.`);
    }
    await this.command.onCase(options, async ({ chain, name }) => {
      const attached = await chain.attachFile({ path, contentType }).resolve();
      if (attached.isOk()) {
        this.presenter.presentCaseFileAttached({ name, file: attached.unwrap() });
        return;
      }
      const error = attached.unwrapErr();
      if (!(error instanceof WaldeLocalError)) {
        throw error;
      }
      this.presenter.presentFailure({ message: `Cannot read '${path}': ${error.cause?.message ?? error.message}`, hint: null });
    });
  }
}
