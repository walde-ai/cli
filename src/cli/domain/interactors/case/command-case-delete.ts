import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCaseDeleteOptions extends OneCaseOptions {
  /** Skips the question. */
  readonly confirm: boolean;
}

/**
 * `walde case delete`: deletes a resolved case for good. It asks about a case
 * in any status, because somebody can resolve it before the platform looks:
 * nobody loses a case without a question. The platform refuses the others.
 */
export class CommandCaseDelete {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ confirm, ...options }: CommandCaseDeleteOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain }) => {
      if (!confirm && !(await this.presenter.requestDeleteConfirmation(await answerOf(chain.get())))) {
        this.presenter.presentCaseNotDeleted();
        return;
      }
      this.presenter.presentCaseDeleted(await answerOf(chain.delete()));
    });
  }
}
