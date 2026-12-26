import { describe, expect, it } from 'vitest';
import { WaldeCaseError, WaldeSystemError } from '@walde.ai/sdk';

import type { PresentCaseInput } from '@/cli/domain/ports/presenters/i-case-presenter';

import { CommandCaseShow } from '../command-case-show';
import { attemptOf, CASE_ID, caseOf, executionOf, forbidden, RUN, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

async function show(answers: Record<string, Answer>, options: { case?: string; json?: boolean } = {}): Promise<CaseCommandSetup> {
  const setup = setupCaseCommand(answers);
  await new CommandCaseShow(setup.command, setup.presenter).execute({ case: '1042', json: false, ...options });
  return setup;
}

const presented = ({ output }: CaseCommandSetup): PresentCaseInput => {
  expect(output.map(([method]) => method)).toEqual(['presentCase']);
  return output[0][1] as PresentCaseInput;
};

describe('walde case show', () => {
  it('shows the step that the latest run is on', async () => {
    const execution = executionOf({ status: 'running', current: { step: 'createOrder', entry: 9, iteration: 0, iterations: null, attempt: 2, attemptStatus: 'running' } });
    const setup = await show({ get: caseOf(), execution });

    expect(setup.requests).toEqual([['1042', 'get', {}], ['1042', 'execution', {}]]);
    expect(presented(setup)).toMatchObject({ found: caseOf(), execution, reached: { step: 'createOrder', attempt: 2, status: 'running' } });
  });

  it('finds the last step of a run that succeeded in its attempts, read to the end', async () => {
    const pages = [
      { items: [attemptOf({ step: 'classify' })], nextCursor: 'c1' },
      { items: [attemptOf({ step: 'escalateComplaint', attempt: 3 })], nextCursor: '' },
    ];
    const setup = await show({ get: caseOf(), execution: executionOf(), attempts: (_: unknown, before: number) => pages[before] });

    expect(setup.requests.slice(2)).toEqual([
      ['1042', 'attempts', { limit: 200, cursor: '', executionId: RUN }],
      ['1042', 'attempts', { limit: 200, cursor: 'c1', executionId: RUN }],
    ]);
    expect(presented(setup).reached).toMatchObject({ step: 'escalateComplaint', attempt: 3, status: 'succeeded' });
  });

  it('reads no attempts for JSON, which holds the answers as they are', async () => {
    const setup = await show({ get: caseOf(), execution: executionOf() }, { json: true });

    expect(setup.requests.map(([, op]) => op)).toEqual(['get', 'execution']);
    expect(setup.output).toEqual([['presentJson', { case: caseOf(), execution: executionOf() }]]);
  });

  it('leaves the run out for a caller who may read cases and not runs', async () => {
    const answers = { get: caseOf(), execution: forbidden('home.case.readExecution') };

    expect(presented(await show(answers))).toMatchObject({ execution: null, reached: null });
    expect((await show(answers, { json: true })).output).toEqual([['presentJson', { case: caseOf(), execution: null }]]);
  });

  it('fails when the run cannot be read for any other reason', async () => {
    const lost = new WaldeSystemError('Server error 500', undefined);
    await expect(show({ get: caseOf(), execution: lost })).rejects.toBe(lost);
  });

  it('names a case that does not exist as the caller did', async () => {
    const missing = { get: new WaldeCaseError('not-found', `case ${CASE_ID} does not exist in this site`) };

    expect((await show(missing, { case: '#1042' })).output).toEqual([['presentFailure', { message: "No case #1042 on site 'site-1'.", hint: null }]]);
    const byId = await show(missing, { case: CASE_ID.toLowerCase() });
    expect(byId.requests).toEqual([[CASE_ID, 'get', {}]]);
    expect(byId.output).toEqual([['presentFailure', { message: `No case ${CASE_ID.toLowerCase()} on site 'site-1'.`, hint: null }]]);
  });

  it('refuses an argument that names no case before it looks for the site', async () => {
    const setup = setupCaseCommand({});
    await expect(new CommandCaseShow(setup.command, setup.presenter).execute({ case: 'parcel', json: false })).rejects.toThrow('"parcel" is not a case.');
    expect(setup.resolvedWith).toEqual([]);
  });
});
