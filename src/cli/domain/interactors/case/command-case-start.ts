import { readStartState, type StartStateOptions } from '@/cli/domain/interactors/read-start-state';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCaseStartOptions extends OneCaseOptions, StartStateOptions {
  readonly workflow: string;
  readonly requestId?: string;
  readonly json: boolean;
}

/**
 * `walde case start`: starts another run on a case. It reads the state and
 * prints the run as `walde workflow start` does, which opens a case.
 */
export class CommandCaseStart {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ workflow, state: text, stateFile, requestId, json, ...options }: CommandCaseStartOptions): Promise<void> {
    const state = readStartState({ state: text, stateFile });
    await this.command.onCase(options, async ({ chain }) => {
      const started = await answerOf(chain.startExecution({ workflow, state, ...(requestId === undefined ? {} : { requestId }) }));
      if (json) {
        this.presenter.presentJson(started);
        return;
      }
      this.presenter.presentRunStarted({ workflow, started });
    });
  }
}
