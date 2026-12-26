import type { WaldeCase } from '@walde.ai/sdk';

import { parseResolutionOption } from '@/cli/domain/entities/case/case-options';
import { hasActiveRun } from '@/cli/domain/entities/case/has-active-run';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCaseResolveOptions extends OneCaseOptions {
  readonly resolution: string;
  readonly note?: string;
  /** Skips the question that comes before a run is cancelled. */
  readonly confirm: boolean;
}

/**
 * `walde case resolve`: ends a case with an outcome, and the run that is still
 * active on it. The request names the run that was active before the question,
 * so the platform cancels no other one.
 */
export class CommandCaseResolve {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ resolution: outcome, note, confirm, ...options }: CommandCaseResolveOptions): Promise<void> {
    const resolution = parseResolutionOption(outcome);
    await this.command.onCase(options, async ({ chain }) => {
      const before = await answerOf(chain.get());
      const { executionId } = before.latestExecution;
      const { latestSeq } = await answerOf(chain.execution({ id: executionId }).get());
      const activeExecutionId = hasActiveRun(before) ? executionId : null;
      if (!confirm && activeExecutionId !== null && !(await this.presenter.requestResolveConfirmation(before))) {
        this.presenter.presentCaseNotResolved(before);
        return;
      }
      // An older platform would refuse the name of the run. It is the one that numbers no event of a run either.
      const seen = latestSeq === undefined ? {} : { activeExecutionId };
      const resolved = await answerOf(chain.resolveAs({ resolution, ...(note === undefined ? {} : { note }), ...seen }));
      this.presenter.presentCaseResolved({ resolved, resolution, runCancelled: wasCancelled(before, resolved) });
    });
  }
}

/** Whether resolving cancelled the run. On an older platform it can be one that started after the case was read, which nobody was asked about. */
function wasCancelled({ latestExecution: before }: WaldeCase, { latestExecution: after }: WaldeCase): boolean {
  const already = before.executionId === after.executionId && before.state === 'cancelled';
  return after.state === 'cancelled' && !already;
}
