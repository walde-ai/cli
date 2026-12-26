import type { CaseExecutionFuture, WaldeCaseAttempt } from '@walde.ai/sdk';

import { CASE_RECORDS_PER_REQUEST } from '@/cli/domain/entities/case/case-command-limits';

import { answerOf } from './case-command';

/** All attempts of a run in the order they started, of one step when it is given. */
export async function readCaseAttempts(run: CaseExecutionFuture, step?: string): Promise<readonly WaldeCaseAttempt[]> {
  const attempts: WaldeCaseAttempt[] = [];
  let cursor = '';
  do {
    const page = await answerOf(run.attempts({ ...(step === undefined ? {} : { step }), limit: CASE_RECORDS_PER_REQUEST, cursor }));
    attempts.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== '');
  return attempts;
}
