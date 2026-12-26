import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';
import { usersOfAuthor } from './case-people';
import { CaseUserNames } from './case-user-names';

export interface CommandCaseFileListOptions extends OneCaseOptions {
  readonly json: boolean;
}

/** `walde case file list`: the files of a case. */
export class CommandCaseFileList {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ json, ...options }: CommandCaseFileListOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain, name, target }) => {
      const files = await answerOf(chain.files());
      if (json) {
        this.presenter.presentJson({ items: files });
        return;
      }
      const nameOf = await new CaseUserNames(target.cases()).of(files.flatMap(({ author }) => usersOfAuthor(author)));
      this.presenter.presentCaseFiles({ name, files, nameOf });
    });
  }
}
