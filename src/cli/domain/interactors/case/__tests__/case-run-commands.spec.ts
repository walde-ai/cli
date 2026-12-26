import { describe, expect, it } from 'vitest';
import { WaldeWorkflowError, type WaldeCaseExecution } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { CommandCaseCancel, type CommandCaseCancelOptions } from '../command-case-cancel';
import { CommandCasePause } from '../command-case-pause';
import { CommandCaseRestore, type CommandCaseRestoreOptions } from '../command-case-restore';
import { CommandCaseResume } from '../command-case-resume';
import { attemptOf, caseOf, executionOf, RUN, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

const current = { step: 'checkStock', entry: 4, iteration: 0, iterations: null, attempt: 1, attemptStatus: 'running' } as const;
const RUNNING = executionOf({ status: 'running', current, operations: ['pause', 'cancel'] });
const NAME = '#1042';
const ENDED = 'This run has ended (succeeded) and cannot be cancelled.';

const operations = ({ requests }: CaseCommandSetup): readonly string[] => requests.map(([, op]) => op);

/** A terminal at which every question gets the same answer. */
const answering = (answer: () => boolean): Partial<ICasePresenter> => ({
  requestCancelConfirmation: async () => answer(),
  requestRestoreConfirmation: async () => answer(),
});

describe('walde case pause', () => {
  it.each<[string, Partial<WaldeCaseExecution>, string | null]>([
    ['a step that runs', {}, 'checkStock'],
    ['no step that waits for an answer', { status: 'waiting' }, null],
    ['no step that waits for its next attempt', { current: { ...current, attemptStatus: 'failed' } }, null],
    ['no step before the first one', { status: 'pending', current: null }, null],
  ])('holds the run it has read, and names %s', async (_, changed, running) => {
    const setup = setupCaseCommand({ execution: { ...RUNNING, ...changed }, pause: caseOf() });
    await new CommandCasePause(setup.command, setup.presenter).execute({ case: '1042', reason: 'The price list is wrong' });

    expect(setup.requests).toEqual([['1042', 'execution', {}], ['1042', 'pause', { executionId: RUN, reason: 'The price list is wrong' }]]);
    expect(setup.output).toEqual([['presentRunPaused', { paused: caseOf(), running }]]);
  });

  it('passes a refusal on', async () => {
    const setup = setupCaseCommand({ execution: RUNNING, pause: new WaldeWorkflowError('already-paused', 'This run is already paused.') });
    await new CommandCasePause(setup.command, setup.presenter).execute({ case: '1042', reason: 'Again' });
    expect(setup.output).toEqual([['presentFailure', { message: 'This run is already paused.', hint: null }]]);
  });
});

describe('walde case resume', () => {
  it('lets the latest run go on', async () => {
    const setup = setupCaseCommand({ resume: caseOf() });
    await new CommandCaseResume(setup.command, setup.presenter).execute({ case: '1042' });
    expect(setup.requests).toEqual([['1042', 'resume', {}]]);
    expect(setup.output).toEqual([['presentRunResumed', caseOf()]]);
  });
});

interface Asked<Options> {
  readonly answers: Record<string, Answer>;
  readonly options?: Partial<Options>;
  readonly answer?: () => boolean;
}

describe('walde case cancel', () => {
  async function cancel({ answers, options = {}, answer = () => true }: Asked<CommandCaseCancelOptions>): Promise<CaseCommandSetup> {
    const setup = setupCaseCommand(answers, {}, answering(answer));
    await new CommandCaseCancel(setup.command, setup.presenter).execute({ case: '1042', confirm: false, ...options });
    return setup;
  }

  it('asks, and ends the run that the question was about', async () => {
    const setup = await cancel({ answers: { execution: RUNNING, cancel: caseOf() } });
    expect(setup.requests).toEqual([['1042', 'execution', {}], ['1042', 'cancel', { executionId: RUN }]]);
    expect(setup.output).toEqual([['requestCancelConfirmation', { name: NAME, workflow: 'handle-customer-request' }], ['presentRunCancelled', caseOf()]]);
  });

  it('changes nothing when the answer is no', async () => {
    const setup = await cancel({ answers: { execution: RUNNING }, answer: () => false });
    expect(operations(setup)).toEqual(['execution']);
    expect(setup.output.at(-1)).toEqual(['presentRunNotCancelled']);
  });

  it('changes nothing when there is no terminal to ask on', async () => {
    const noTerminal = new UserError('Cannot ask');
    await expect(cancel({ answers: { execution: RUNNING }, answer: () => { throw noTerminal; } })).rejects.toBe(noTerminal);
  });

  it('asks nothing with --confirm, nor about a run that has ended, which the platform refuses', async () => {
    expect((await cancel({ answers: { execution: RUNNING, cancel: caseOf() }, options: { confirm: true } })).output).toEqual([['presentRunCancelled', caseOf()]]);

    const refused = await cancel({ answers: { execution: executionOf(), cancel: new WaldeWorkflowError('run-ended', ENDED) } });
    expect(refused.output).toEqual([['presentFailure', { message: ENDED, hint: null }]]);
  });
});

describe('walde case restore', () => {
  const FIRST = attemptOf({ step: 'draftAnswer', attempt: 1 });
  const LAST = attemptOf({ step: 'draftAnswer', attempt: 3 });
  const FOUND = { execution: executionOf({ status: 'failed' }), attempts: { items: [LAST, FIRST], nextCursor: '' }, restore: caseOf() };

  async function restore({ answers, options = {}, answer = () => true }: Asked<CommandCaseRestoreOptions>): Promise<CaseCommandSetup> {
    const setup = setupCaseCommand(answers, {}, answering(answer));
    await new CommandCaseRestore(setup.command, setup.presenter).execute({ case: '1042', step: 'draftAnswer', confirm: false, ...options });
    return setup;
  }

  it('asks, and goes back to before the last visit of the step', async () => {
    const setup = await restore({ answers: FOUND });
    expect(setup.requests).toEqual([
      ['1042', 'execution', {}],
      ['1042', 'attempts', { step: 'draftAnswer', limit: 200, cursor: '', executionId: RUN }],
      ['1042', 'restore', { attemptId: LAST.id, latestSeq: 24 }],
    ]);
    expect(setup.output).toEqual([
      ['requestRestoreConfirmation', { name: NAME, attempt: LAST }],
      ['presentRunRestored', { restored: caseOf(), step: 'draftAnswer' }],
    ]);
  });

  it('takes the attempt that is named, and asks nothing with --confirm', async () => {
    const setup = await restore({ answers: FOUND, options: { attempt: '7.0.1', confirm: true } });
    expect(setup.requests.at(-1)).toEqual(['1042', 'restore', { attemptId: FIRST.id, latestSeq: 24 }]);
    expect(setup.output.map(([method]) => method)).toEqual(['presentRunRestored']);
  });

  it('changes nothing when the answer is no, or the attempt is not there', async () => {
    const declined = await restore({ answers: FOUND, answer: () => false });
    expect(operations(declined)).toEqual(['execution', 'attempts']);
    expect(declined.output.at(-1)).toEqual(['presentRunNotRestored']);

    const missing = await restore({ answers: FOUND, options: { attempt: '5' } });
    expect(operations(missing)).toEqual(['execution', 'attempts']);
    expect(missing.output).toEqual([['presentFailure', { message: 'draftAnswer has no attempt 5. Its attempts: 7.0.1, 7.0.3.', hint: null }]]);
  });

  it.each([false, true])('sends the run as it was read before anything was asked, once, and tells that it has changed since, with --confirm: %j', async (confirm) => {
    const message = 'This run has changed since you looked at it. Look at it again, then decide.';
    const setup = await restore({
      answers: {
        ...FOUND,
        execution: (_: unknown, before: number) => executionOf({ status: 'failed', latestSeq: 24 + before }),
        restore: new WaldeWorkflowError('busy', message),
      },
      options: { confirm },
    });
    expect(operations(setup)).toEqual(['execution', 'attempts', 'restore']);
    expect(setup.requests.at(-1)).toEqual(['1042', 'restore', { attemptId: LAST.id, latestSeq: 24 }]);
    expect(setup.output.at(-1)).toEqual(['presentFailure', { message, hint: null }]);
  });

  it('restores also on a platform that numbers no event, which would refuse one', async () => {
    const { latestSeq: _, ...execution } = FOUND.execution;
    const setup = await restore({ answers: { ...FOUND, execution } });
    expect(JSON.stringify(setup.requests.at(-1))).toBe(JSON.stringify(['1042', 'restore', { attemptId: LAST.id }]));
    expect(setup.output.at(-1)).toEqual(['presentRunRestored', { restored: caseOf(), step: 'draftAnswer' }]);
  });

  it('asks nothing about a run that is active, which the platform refuses', async () => {
    const message = 'This run is still active. Pause or cancel it before you restore it.';
    const setup = await restore({ answers: { ...FOUND, execution: RUNNING, restore: new WaldeWorkflowError('run-active', message) } });
    expect(setup.output).toEqual([['presentFailure', { message, hint: null }]]);
  });

  it('refuses an attempt that it cannot read before it looks for the site', async () => {
    await expect(restore({ answers: {}, options: { attempt: 'last' } })).rejects.toThrow('--attempt must be a number');
  });
});
