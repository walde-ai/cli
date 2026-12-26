import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCaseCancelOptions extends OneCaseOptions {
  /** Skips the question. */
  readonly confirm: boolean;
}

/**
 * `walde case cancel`: ends the latest run of a case. It cancels the run that
 * the question was about, also when the case has got a newer one since. A run
 * that cannot be cancelled is no question, and the platform says why.
 */
export class CommandCaseCancel {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ confirm, ...options }: CommandCaseCancelOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain, name }) => {
      const { id: executionId, workflow, operations } = await answerOf(chain.execution().get());
      if (!confirm && operations.includes('cancel') && !(await this.presenter.requestCancelConfirmation({ name, workflow }))) {
        this.presenter.presentRunNotCancelled();
        return;
      }
      this.presenter.presentRunCancelled(await answerOf(chain.cancelExecution({ executionId })));
    });
  }
}
