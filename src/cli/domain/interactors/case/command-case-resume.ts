import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

/** `walde case resume`: lets the latest run of a case go on after a pause. */
export class CommandCaseResume {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute(options: OneCaseOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain }) => {
      this.presenter.presentRunResumed(await answerOf(chain.resumeExecution()));
    });
  }
}
