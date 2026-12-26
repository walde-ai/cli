import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCaseReopenOptions extends OneCaseOptions {
  readonly reason: string;
}

/** `walde case reopen`: opens a resolved case again. */
export class CommandCaseReopen {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ reason, ...options }: CommandCaseReopenOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain }) => {
      this.presenter.presentCaseReopened(await answerOf(chain.reopen({ reason })));
    });
  }
}
