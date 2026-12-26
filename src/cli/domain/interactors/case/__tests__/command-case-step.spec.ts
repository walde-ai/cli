import { describe, expect, it } from 'vitest';
import { WaldeCaseError, type WaldeCaseAttempt } from '@walde.ai/sdk';

import type { PresentCaseStepInput } from '@/cli/domain/ports/presenters/i-case-presenter';

import { CommandCaseStep, type CommandCaseStepOptions } from '../command-case-step';
import { attemptOf, executionOf, RUN, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

const OLDER_RUN = '01KD5T7Q2N5K7J9M1P3R5T7V00';
const FAILED = attemptOf({ attempt: 1, status: 'failed', hasOutput: false, error: { code: 'step/failed', message: 'The mail server did not answer' } });
const SUCCEEDED = attemptOf({ attempt: 2 });

const attempts = (...items: readonly WaldeCaseAttempt[]) => ({ step }: Record<string, unknown>): object => ({
  items: items.filter((attempt) => step === undefined || attempt.step === step),
  nextCursor: '',
});

async function step(answers: Record<string, Answer>, options: Partial<CommandCaseStepOptions> = {}): Promise<CaseCommandSetup> {
  const setup = setupCaseCommand({
    execution: executionOf(),
    payload: ({ part }: Record<string, unknown>) => ({ value: { part } }),
    ...answers,
  });
  await new CommandCaseStep(setup.command, setup.presenter).execute({ case: '1042', step: 'notifyOwner', json: false, ...options });
  return setup;
}

const presented = ({ output }: CaseCommandSetup): PresentCaseStepInput => {
  expect(output.map(([method]) => method)).toEqual(['presentStep']);
  return output[0][1] as PresentCaseStepInput;
};

describe('walde case step', () => {
  it('shows the last attempt with its input and output, all read from one run', async () => {
    const setup = await step({ attempts: attempts(SUCCEEDED, FAILED) });

    expect(setup.requests).toEqual([
      ['1042', 'execution', {}],
      ['1042', 'attempts', { step: 'notifyOwner', limit: 200, cursor: '', executionId: RUN }],
      ['1042', 'payload', { attemptId: SUCCEEDED.id, part: 'input', executionId: RUN }],
      ['1042', 'payload', { attemptId: SUCCEEDED.id, part: 'output', executionId: RUN }],
    ]);
    expect(presented(setup)).toEqual({
      runId: RUN,
      attempts: [FAILED, SUCCEEDED],
      chosen: SUCCEEDED,
      input: { value: { part: 'input' } },
      output: { value: { part: 'output' } },
    });
  });

  it('loads only what the attempt has, and shows a named one', async () => {
    const setup = await step({ attempts: attempts(FAILED, SUCCEEDED) }, { attempt: '7.0.1' });

    expect(setup.requests.filter(([, op]) => op === 'payload')).toHaveLength(1);
    expect(presented(setup)).toMatchObject({ chosen: FAILED, input: { value: { part: 'input' } }, output: null });
  });

  it('looks into an earlier run', async () => {
    const setup = await step({ execution: executionOf({ id: OLDER_RUN }), attempts: attempts(SUCCEEDED) }, { run: OLDER_RUN });

    expect(setup.requests.every(([, , { executionId }]) => executionId === OLDER_RUN)).toBe(true);
    expect(presented(setup).runId).toBe(OLDER_RUN);
  });

  it('reads the attempts to the end', async () => {
    const pages = [{ items: [FAILED], nextCursor: 'c1' }, { items: [SUCCEEDED], nextCursor: '' }];
    const setup = await step({ attempts: (_: unknown, before: number) => pages[before] });

    expect(presented(setup)).toMatchObject({ attempts: [FAILED, SUCCEEDED], chosen: SUCCEEDED });
  });

  it('prints the names of all attempts as JSON, and null for what the chosen one lacks', async () => {
    const setup = await step({ attempts: attempts(FAILED, SUCCEEDED), payload: { value: null } }, { attempt: '1', json: true });

    expect(setup.output).toEqual([['presentJson', { attempts: ['7.0.1', '7.0.2'], attempt: FAILED, input: null, output: null }]]);
  });

  it('names the steps of the run when none is called so', async () => {
    const known = [attemptOf({ step: 'classify' }), FAILED, SUCCEEDED];
    const setup = await step({ attempts: attempts(...known) }, { step: 'notify' });

    expect(setup.output).toEqual([['presentFailure', {
      message: `The run ${RUN} has no attempt of "notify". Its steps so far: classify, notifyOwner.`,
      hint: null,
    }]]);
    expect((await step({ attempts: attempts() })).output).toEqual([['presentFailure', {
      message: `The run ${RUN} has no attempt of "notifyOwner". It has not started a step yet.`,
      hint: null,
    }]]);
  });

  it('names the last twenty attempts when the one asked for does not exist', async () => {
    const setup = await step({ attempts: attempts(FAILED, SUCCEEDED) }, { attempt: '5' });
    expect(setup.output).toEqual([['presentFailure', { message: 'notifyOwner has no attempt 5. Its attempts: 7.0.1, 7.0.2.', hint: null }]]);

    const many = Array.from({ length: 25 }, (_, index) => attemptOf({ iteration: index }));
    const [, failure] = (await step({ attempts: attempts(...many) }, { attempt: '2' })).output[0];
    expect((failure as { message: string }).message).toMatch(/^notifyOwner has no attempt 2\. Its attempts: 7\.5\.1, .*7\.24\.1\.$/);
  });

  it('tells that the run does not exist, and refuses an attempt it cannot read before any request', async () => {
    const setup = await step({ execution: new WaldeCaseError('execution-not-found', 'The case has no such run.') }, { run: 'nope' });
    expect(setup.output).toEqual([['presentFailure', { message: 'The case has no such run.', hint: null }]]);

    await expect(step({}, { attempt: 'last' })).rejects.toThrow('--attempt must be a number');
  });
});
