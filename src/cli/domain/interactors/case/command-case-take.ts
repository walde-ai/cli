import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

/** `walde case take`: gives the case to the user of the credentials. */
export class CommandCaseTake {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute(options: OneCaseOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain }) => {
      this.presenter.presentCaseTaken(await answerOf(chain.take()));
    });
  }
}
