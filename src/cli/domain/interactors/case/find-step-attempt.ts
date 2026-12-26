import type { CaseExecutionFuture, WaldeCaseAttempt } from '@walde.ai/sdk';

import { CASE_ATTEMPTS_SHOWN } from '@/cli/domain/entities/case/case-command-limits';
import type { CaseFailure } from '@/cli/domain/entities/case/case-failure';
import { type AttemptChoice, inOrderOfPlace, nameOfAttempt, selectAttempt } from '@/cli/domain/entities/case/select-attempt';

import { readCaseAttempts } from './read-case-attempts';

export interface StepAttemptQuery {
  /** The run by its id: the case can get a newer one between two reads. */
  readonly run: CaseExecutionFuture;
  readonly runId: string;
  readonly step: string;
  /** `--attempt` as it was given, and what it asks for. */
  readonly attempt: string | undefined;
  readonly choice: AttemptChoice;
}

export type StepAttemptSearch =
  /** `attempts` are all of the step, in their order. */
  | { readonly kind: 'found'; readonly attempts: readonly WaldeCaseAttempt[]; readonly chosen: WaldeCaseAttempt }
  | { readonly kind: 'missing'; readonly failure: CaseFailure };

/** The attempt of a step that a command names, or what to tell somebody who named one that is not there. */
export async function findStepAttempt({ run, runId, step, attempt, choice }: StepAttemptQuery): Promise<StepAttemptSearch> {
  const attempts = inOrderOfPlace(await readCaseAttempts(run, step));
  const chosen = selectAttempt(attempts, choice);
  if (chosen !== null) {
    return { kind: 'found', attempts, chosen };
  }
  return { kind: 'missing', failure: attempts.length === 0 ? await unknownStep({ run, runId, step }) : unknownAttempt({ step, attempt, attempts }) };
}

async function unknownStep({ run, runId, step }: Pick<StepAttemptQuery, 'run' | 'runId' | 'step'>): Promise<CaseFailure> {
  const steps = [...new Set((await readCaseAttempts(run)).map((attempt) => attempt.step))];
  const known = steps.length === 0 ? 'It has not started a step yet.' : `Its steps so far: ${steps.join(', ')}.`;
  return { message: `The run ${runId} has no attempt of "${step}". ${known}`, hint: null };
}

function unknownAttempt({ step, attempt, attempts }: Pick<StepAttemptQuery, 'step' | 'attempt'> & { readonly attempts: readonly WaldeCaseAttempt[] }): CaseFailure {
  const last = attempts.slice(-CASE_ATTEMPTS_SHOWN).map(nameOfAttempt).join(', ');
  return { message: `${step} has no attempt ${attempt}. Its attempts: ${last}.`, hint: null };
}
