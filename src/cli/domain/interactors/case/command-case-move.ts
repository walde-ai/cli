import { WaldeWorkflowError, type WaldeCase, type WaldeCaseExecution } from '@walde.ai/sdk';

import type { ICasePresenter, RepeatedByMove } from '@/cli/domain/ports/presenters/i-case-presenter';
import { commandOnSite, type GivenPlace } from '@/cli/domain/utils/command-on-site';

import { answerOf, type CaseCommand, type OneCaseOptions, type OpenedCase } from './case-command';
import { readCaseAttempts } from './read-case-attempts';

export interface CommandCaseMoveOptions extends OneCaseOptions, GivenPlace {
  /** Continues the run after the move. */
  readonly resume: boolean;
  /** Skips the question. */
  readonly confirm: boolean;
}

type Outcome =
  | { readonly kind: 'moved'; readonly moved: WaldeCase }
  /** The request was refused, and the run is on another version all the same. */
  | { readonly kind: 'moved-only'; readonly run: WaldeCaseExecution }
  | { readonly kind: 'declined' }
  /** Something else changed the run after it was read. */
  | { readonly kind: 'changed' };

/**
 * `walde case move`: takes the paused run of a case to the current version of
 * its workflow. The platform gets the state of the run that the question was
 * about, so an answer never moves a run that has changed since. It asks also
 * about a run that says it cannot be moved: a push can make that possible
 * before the platform looks, and nobody would have agreed. The platform can
 * move a run and then fail to continue it, so after a refusal the command
 * looks which version the run is on.
 */
export class CommandCaseMove {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ resume, confirm, stage, ...options }: CommandCaseMoveOptions): Promise<void> {
    const { case: named, ...place } = { ...options, stage };
    const commandFor = (verb: string): string => commandOnSite(['walde', 'case', verb, named.replace(/^#/, '')], place);
    await this.command.onCase(options, async (opened) => {
      const first = await this.attempt(opened, { resume, confirm });
      // Without a question, nobody has seen the run as it is now.
      const outcome = first.kind === 'changed' && !confirm ? await this.attempt(opened, { resume, confirm }) : first;
      switch (outcome.kind) {
        case 'declined':
          this.presenter.presentRunNotMoved();
          return;
        case 'changed':
          this.presenter.presentFailure({ message: 'The run changed in the meantime, so the command stopped.', hint: `See where it is, then try again: ${commandFor('show')}` });
          return;
        case 'moved-only':
          this.presentMovedOnly(outcome.run, { resume, resumeCommand: commandFor('resume') });
          return;
        case 'moved': {
          const { version } = await answerOf(opened.chain.execution({ id: outcome.moved.latestExecution.executionId }).get());
          this.presenter.presentRunMoved({ moved: outcome.moved, version, resumed: resume, resumeCommand: commandFor('resume') });
        }
      }
    });
  }

  private async attempt(opened: OpenedCase, { resume, confirm }: Pick<CommandCaseMoveOptions, 'resume' | 'confirm'>): Promise<Outcome> {
    const { chain } = opened;
    const run = await answerOf(chain.execution().get());
    if (!confirm && !(await this.ask(opened, run))) {
      return { kind: 'declined' };
    }
    try {
      return { kind: 'moved', moved: await answerOf(chain.moveExecution({ executionId: run.id, latestSeq: run.latestSeq, resume })) };
    } catch (error) {
      if (!(error instanceof WaldeWorkflowError)) {
        throw error;
      }
      const now = await answerOf(chain.execution({ id: run.id }).get());
      if (now.version !== run.version) {
        return { kind: 'moved-only', run: now };
      }
      if (error.reason === 'busy') {
        return { kind: 'changed' };
      }
      throw error;
    }
  }

  /** Whoever moved it, the run is where it was to go. The command fails when it was also to be continued and is not. */
  private presentMovedOnly({ version, status }: WaldeCaseExecution, { resume, resumeCommand }: { readonly resume: boolean; readonly resumeCommand: string }): void {
    if (status !== 'paused') {
      this.presenter.presentRunMovedBefore({ version, resumeCommand: null });
    } else if (resume) {
      this.presenter.presentFailure({ message: `The run has moved to version ${version}, but it could not be continued.`, hint: `It is still paused: ${resumeCommand}` });
    } else {
      this.presenter.presentRunMovedBefore({ version, resumeCommand });
    }
  }

  private async ask(opened: OpenedCase, run: WaldeCaseExecution): Promise<boolean> {
    const workflow = (await answerOf(opened.target.cases().workflows())).find(({ name }) => name === run.workflow);
    return this.presenter.requestMoveConfirmation({
      ...{ name: opened.name, workflow: run.workflow },
      version: workflow?.version ?? null,
      repeated: await repeatedByMove(opened, run),
    });
  }
}

/** What runs a second time after the move, or null for a run that goes on behind a finished step. */
async function repeatedByMove({ chain }: OpenedCase, { id, current }: WaldeCaseExecution): Promise<RepeatedByMove | null> {
  if (current === null) {
    return null;
  }
  const { step, entry, iteration, iterations, attempt, attemptStatus } = current;
  const finished = attemptStatus === 'succeeded' ? iteration + 1 : iteration;
  if (iterations !== null && finished > 0 && finished < iterations) {
    return { kind: 'list', step, finished };
  }
  if (attemptStatus !== 'failed' && attemptStatus !== 'timed-out') {
    return null;
  }
  const attempts = await readCaseAttempts(chain.execution({ id }), step);
  const last = attempts.find((candidate) => candidate.entry === entry && candidate.iteration === iteration && candidate.attempt === attempt);
  return (last?.retryAt ?? null) === null ? null : { kind: 'retry' };
}
