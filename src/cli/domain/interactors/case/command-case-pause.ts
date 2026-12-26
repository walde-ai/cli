import type { WaldeCaseExecution } from '@walde.ai/sdk';

import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCasePauseOptions extends OneCaseOptions {
  readonly reason: string;
}

/** `walde case pause`: holds the latest run of a case at its next step. */
export class CommandCasePause {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ reason, ...options }: CommandCasePauseOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain }) => {
      const run = await answerOf(chain.execution().get());
      const paused = await answerOf(chain.pauseExecution({ executionId: run.id, reason }));
      this.presenter.presentRunPaused({ paused, running: runningStepOf(run) });
    });
  }
}

/** The step whose task works now. One that waits for an answer does not. */
function runningStepOf({ status, current }: WaldeCaseExecution): string | null {
  return status === 'running' && current?.attemptStatus === 'running' ? current.step : null;
}
