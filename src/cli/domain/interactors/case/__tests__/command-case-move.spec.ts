import { describe, expect, it } from 'vitest';
import { WaldeWorkflowError, type WaldeCaseExecution } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

import { CommandCaseMove, type CommandCaseMoveOptions } from '../command-case-move';
import { attemptOf, caseOf, executionOf, RUN, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

type Current = NonNullable<WaldeCaseExecution['current']>;
const current: Current = { step: 'createOrder', entry: 2, iteration: 0, iterations: null, attempt: 1, attemptStatus: 'succeeded' };
const PAUSED = executionOf({ status: 'paused', current, operations: ['resume', 'cancel', 'move'], latestSeq: 12 });
const MOVED = executionOf({ status: 'running', version: 5, operations: ['pause', 'cancel'], latestSeq: 15 });
const WORKFLOWS = { items: [{ name: 'refund', state: 'active', version: 9 }, { name: 'handle-customer-request', state: 'active', version: 5 }] };
const BUSY = new WaldeWorkflowError('busy', 'The run is busy.');
const CHANGED = 'The run changed in the meantime, so the command stopped.';

/** The runs that the platform answers one after the other. The last one stays. */
const inTurn = (...values: readonly unknown[]): Answer => (_: unknown, before: number) => values[Math.min(before, values.length - 1)];

async function move(answers: Record<string, Answer>, options: Partial<CommandCaseMoveOptions> = {}, answer: () => boolean = () => true): Promise<CaseCommandSetup> {
  const setup = setupCaseCommand({ workflows: WORKFLOWS, ...answers }, {}, { requestMoveConfirmation: async () => answer() });
  await new CommandCaseMove(setup.command, setup.presenter).execute({ case: '#1042', resume: false, confirm: false, ...options });
  return setup;
}
const moves = ({ requests }: CaseCommandSetup): readonly unknown[] => requests.filter(([, op]) => op === 'move').map(([, , members]) => members);
const named = { name: '#1042', workflow: 'handle-customer-request', version: 5 };

describe('walde case move', () => {
  it('asks, and moves the run in the state that the question was about', async () => {
    const setup = await move({ execution: inTurn(PAUSED, MOVED), move: caseOf() }, { siteId: 'site-1' });
    expect(moves(setup)).toEqual([{ executionId: RUN, latestSeq: 12, resume: false }]);
    expect(setup.output).toEqual([
      ['requestMoveConfirmation', { ...named, repeated: null }],
      ['presentRunMoved', { moved: caseOf(), version: 5, resumed: false, resumeCommand: 'walde case resume 1042 --site-id site-1' }],
    ]);
  });

  it('prints a command for the same walde dev', async () => {
    const setup = await move({ execution: inTurn(PAUSED, MOVED), move: caseOf() }, { local: true, port: 3005, confirm: true });
    expect(setup.output).toEqual([['presentRunMoved', expect.objectContaining({ resumeCommand: 'walde case resume 1042 --local --port 3005' })]]);
  });

  it.each<[string, Partial<Current>, unknown]>([
    ['the finished items of a list', { iteration: 3, iterations: 12, attemptStatus: 'failed' }, { kind: 'list', step: 'createOrder', finished: 3 }],
    ['the item that has just ended with them', { iteration: 2, iterations: 12 }, { kind: 'list', step: 'createOrder', finished: 3 }],
    ['nothing of a list that is done', { iteration: 11, iterations: 12 }, null],
    ['nothing of a list at its first item', { iterations: 12, attempt: 0, attemptStatus: 'none' }, null],
    ['a step whose retry is due', { attempt: 2, attemptStatus: 'timed-out' }, { kind: 'retry' }],
    ['no step that failed for good', { attempt: 3, attemptStatus: 'failed' }, null],
  ])('says what runs a second time: %s', async (_, changed, repeated) => {
    const attempts = { items: [1, 2, 3].map((attempt) => attemptOf({ step: 'createOrder', entry: 2, attempt, retryAt: attempt === 3 ? null : '2026-12-27T09:15:00.000Z' })), nextCursor: '' };
    const setup = await move({ execution: { ...PAUSED, current: { ...current, ...changed } }, attempts }, {}, () => false);
    expect(setup.output).toEqual([['requestMoveConfirmation', { ...named, repeated }], ['presentRunNotMoved']]);
    expect(moves(setup)).toEqual([]);
  });

  it('asks nothing with --confirm, and continues the run with --resume', async () => {
    const setup = await move({ execution: inTurn(PAUSED, MOVED), move: caseOf() }, { confirm: true, resume: true });
    expect(moves(setup)).toEqual([{ executionId: RUN, latestSeq: 12, resume: true }]);
    expect(setup.output).toEqual([['presentRunMoved', expect.objectContaining({ version: 5, resumed: true })]]);
  });

  it('asks also about a run that says it cannot be moved, because a push can change that, and lets the platform say why', async () => {
    const message = 'This run is already on the current version.';
    const execution = { ...PAUSED, operations: ['resume', 'cancel'] };
    const setup = await move({ execution, move: new WaldeWorkflowError('already-current', message) });
    expect(setup.output).toEqual([['requestMoveConfirmation', { ...named, repeated: null }], ['presentFailure', { message, hint: null }]]);
    expect(moves(await move({ execution }, {}, () => false))).toEqual([]);
  });

  it.each([
    ['is still paused, and fails', { status: 'paused' }, true, ['presentFailure', { message: 'The run has moved to version 5, but it could not be continued.', hint: 'It is still paused: walde case resume 1042' }]],
    ['goes on', { status: 'running' }, true, ['presentRunMovedBefore', { version: 5, resumeCommand: null }]],
    ['is still paused, as it was asked for', { status: 'paused' }, false, ['presentRunMovedBefore', { version: 5, resumeCommand: 'walde case resume 1042' }]],
  ] as const)('says after a refusal that the run has moved when it has: it %s', async (_, changed, resume, expected) => {
    const setup = await move({ execution: inTurn(PAUSED, { ...PAUSED, version: 5, latestSeq: 13, ...changed }), move: BUSY }, { confirm: true, resume });
    expect(moves(setup)).toHaveLength(1);
    expect(setup.output).toEqual([expected]);
  });

  it('reads a run that has changed again, and asks once more', async () => {
    const setup = await move({ execution: inTurn(PAUSED, { ...PAUSED, latestSeq: 14 }, { ...PAUSED, latestSeq: 14 }, MOVED), move: inTurn(BUSY, caseOf()) });
    expect(moves(setup)).toEqual([expect.objectContaining({ latestSeq: 12 }), expect.objectContaining({ latestSeq: 14 })]);
    expect(setup.output.map(([method]) => method)).toEqual(['requestMoveConfirmation', 'requestMoveConfirmation', 'presentRunMoved']);
  });

  it.each([
    ['at the second change', false, 2],
    ['at the first one with --confirm', true, 1],
  ])('stops %s, and says so', async (_, confirm, sent) => {
    const setup = await move({ execution: PAUSED, move: BUSY }, { confirm });
    expect(moves(setup)).toHaveLength(sent);
    expect(setup.output.at(-1)).toEqual(['presentFailure', { message: CHANGED, hint: 'See where it is, then try again: walde case show 1042' }]);
  });

  it('moves nothing when there is no terminal to ask on', async () => {
    const noTerminal = new UserError('Cannot ask');
    await expect(move({ execution: PAUSED }, {}, () => { throw noTerminal; })).rejects.toBe(noTerminal);
  });
});
