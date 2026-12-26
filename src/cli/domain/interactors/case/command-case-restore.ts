import { parseAttemptOption } from '@/cli/domain/entities/case/select-attempt';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';
import { findStepAttempt } from './find-step-attempt';

export interface CommandCaseRestoreOptions extends OneCaseOptions {
  readonly step: string;
  /** As of `walde case step`. Without it, the last visit of the step counts. */
  readonly attempt?: string;
  /** Skips the question. */
  readonly confirm: boolean;
}

/**
 * `walde case restore`: takes the latest run of a case back to before a step.
 * A run that cannot be restored is no question, and the platform says why.
 * The request says which run the question was about, so a run that has changed
 * since, as by a restore that somebody else asked for, stays as it is.
 */
export class CommandCaseRestore {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ step, attempt, confirm, ...options }: CommandCaseRestoreOptions): Promise<void> {
    const choice = parseAttemptOption(attempt);
    await this.command.onCase(options, async ({ chain, name }) => {
      const { id: runId, operations, latestSeq } = await answerOf(chain.execution().get());
      const search = await findStepAttempt({ run: chain.execution({ id: runId }), runId, step, attempt, choice });
      if (search.kind === 'missing') {
        this.presenter.presentFailure(search.failure);
        return;
      }
      const { chosen } = search;
      if (!confirm && operations.includes('restore') && !(await this.presenter.requestRestoreConfirmation({ name, attempt: chosen }))) {
        this.presenter.presentRunNotRestored();
        return;
      }
      // An older platform answers no number and would refuse one. It is then undefined here, and the request goes out without it.
      const restored = await answerOf(chain.restoreExecution({ attemptId: chosen.id, latestSeq }));
      this.presenter.presentRunRestored({ restored, step });
    });
  }
}
