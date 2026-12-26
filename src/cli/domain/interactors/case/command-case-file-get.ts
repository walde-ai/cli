import { WaldeLocalError, WaldeValidationError, type SiteCaseFuture } from '@walde.ai/sdk';

import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCaseFileGetOptions extends OneCaseOptions {
  readonly fileId: string;
  /** Where to save the file. Without it the command prints what is known about the file. */
  readonly out?: string;
}

/** `walde case file get`: the record of a file, or the file at a path where nothing is yet. */
export class CommandCaseFileGet {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ fileId, out, ...options }: CommandCaseFileGetOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain, name }) => {
      if (out === undefined) {
        const { file } = await answerOf(chain.openFile({ id: fileId }));
        this.presenter.presentJson(file);
        return;
      }
      await this.download({ chain, name, fileId, destPath: out });
    });
  }

  private async download({ chain, name, fileId, destPath }: {
    readonly chain: SiteCaseFuture;
    readonly name: string;
    readonly fileId: string;
    readonly destPath: string;
  }): Promise<void> {
    const saved = await chain.downloadFile({ id: fileId, destPath }).resolve();
    if (saved.isOk()) {
      this.presenter.presentCaseFileDownloaded({ name, ...saved.unwrap() });
      return;
    }
    const error = saved.unwrapErr();
    if (error instanceof WaldeValidationError && error.details?.destPath === destPath) {
      this.presenter.presentFailure({ message: `${destPath} already exists. Choose another path for --out.`, hint: null });
    } else if (error instanceof WaldeLocalError) {
      this.presenter.presentFailure({ message: error.message, hint: null });
    } else {
      throw error;
    }
  }
}
