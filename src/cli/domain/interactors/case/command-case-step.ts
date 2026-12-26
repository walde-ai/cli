import type { CaseExecutionFuture, WaldeCaseAttempt } from '@walde.ai/sdk';

import { nameOfAttempt, parseAttemptOption } from '@/cli/domain/entities/case/select-attempt';
import type { CaseStepValue, ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';
import { findStepAttempt } from './find-step-attempt';

export interface CommandCaseStepOptions extends OneCaseOptions {
  readonly step: string;
  readonly attempt?: string;
  /** The id of an earlier run. */
  readonly run?: string;
  readonly json: boolean;
}

/** `walde case step`: what an attempt of a step received and answered. */
export class CommandCaseStep {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ step, attempt, run: named, json, ...options }: CommandCaseStepOptions): Promise<void> {
    const choice = parseAttemptOption(attempt);
    await this.command.onCase(options, async ({ chain }) => {
      // Every read names this run: the case can get a newer one in between.
      const { id: runId } = await answerOf(chain.execution(named === undefined ? undefined : { id: named }).get());
      const run = chain.execution({ id: runId });
      const search = await findStepAttempt({ run, runId, step, attempt, choice });
      if (search.kind === 'missing') {
        this.presenter.presentFailure(search.failure);
        return;
      }
      const { attempts, chosen } = search;
      const [input, output] = await Promise.all([
        chosen.hasInput ? read(run, chosen, 'input') : null,
        chosen.hasOutput ? read(run, chosen, 'output') : null,
      ]);
      if (json) {
        this.presenter.presentJson({ attempts: attempts.map(nameOfAttempt), attempt: chosen, input: input?.value ?? null, output: output?.value ?? null });
        return;
      }
      this.presenter.presentStep({ runId, attempts, chosen, input, output });
    });
  }
}

async function read(run: CaseExecutionFuture, { id }: WaldeCaseAttempt, part: 'input' | 'output'): Promise<CaseStepValue> {
  return { value: await answerOf(run.payload({ attemptId: id, part })) };
}
