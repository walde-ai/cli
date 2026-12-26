import type { CaseUser, SiteCaseFuture, WaldeCase, WaldeCaseExecution } from '@walde.ai/sdk';

import { isForbidden } from '@/cli/domain/entities/case/case-failure';
import type { CaseStepReached, ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';
import { CaseUserNames } from './case-user-names';
import { readCaseAttempts } from './read-case-attempts';

export interface CommandCaseShowOptions extends OneCaseOptions {
  readonly json: boolean;
}

/** `walde case show`: a case and its latest run. */
export class CommandCaseShow {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute(options: CommandCaseShowOptions): Promise<void> {
    await this.command.onCase(options, async ({ chain, target }) => {
      const found = await answerOf(chain.get());
      const execution = await this.latestRun(chain);
      if (options.json) {
        this.presenter.presentJson({ case: found, execution });
        return;
      }
      this.presenter.presentCase({
        found,
        execution,
        reached: execution === null ? null : await this.stepReached(chain, execution),
        nameOf: await new CaseUserNames(target.cases()).of(usersOf(found)),
      });
    });
  }

  /** Null for a caller who may read cases and not runs. */
  private async latestRun(chain: SiteCaseFuture): Promise<WaldeCaseExecution | null> {
    const execution = await chain.execution().get().resolve();
    if (execution.isOk()) {
      return execution.unwrap();
    }
    const error = execution.unwrapErr();
    if (isForbidden(error)) {
      return null;
    }
    throw error;
  }

  /** A run that succeeded has left its last step, which only its attempts still tell. */
  private async stepReached(chain: SiteCaseFuture, { id, status, current }: WaldeCaseExecution): Promise<CaseStepReached | null> {
    if (current !== null) {
      return { step: current.step, attempt: current.attempt, status: current.attemptStatus };
    }
    if (status !== 'succeeded') {
      return null;
    }
    return (await readCaseAttempts(chain.execution({ id }))).at(-1) ?? null;
  }
}

function usersOf({ assignee, requester }: WaldeCase): readonly CaseUser[] {
  return [
    ...(assignee.kind === 'user' ? [assignee.user] : []),
    ...(requester.kind === 'user' ? [requester.user] : []),
  ];
}
