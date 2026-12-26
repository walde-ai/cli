import { describe, expect, it } from 'vitest';
import { WaldeCaseError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

import { CommandCaseCommentAdd } from '../command-case-comment-add';
import { CommandCaseDelete, type CommandCaseDeleteOptions } from '../command-case-delete';
import { CommandCaseReopen } from '../command-case-reopen';
import { CommandCaseTake } from '../command-case-take';
import { CASE_ID, caseOf, eventOf, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

describe('walde case comment add', () => {
  it('writes a note, or what --kind says, and names the case as the caller did', async () => {
    const note = setupCaseCommand({ comment: eventOf('e1') });
    await new CommandCaseCommentAdd(note.command, note.presenter).execute({ case: '1042', text: 'Called.\nWants a refund.' });
    expect(note.requests).toEqual([['1042', 'comment', { text: 'Called.\nWants a refund.', kind: 'note' }]]);
    expect(note.output).toEqual([['presentCommentAdded', { name: '#1042', kind: 'note' }]]);

    const decision = setupCaseCommand({ comment: eventOf('e1') });
    await new CommandCaseCommentAdd(decision.command, decision.presenter).execute({ case: CASE_ID, text: 'Refund', kind: 'decision' });
    expect(decision.output).toEqual([['presentCommentAdded', { name: CASE_ID, kind: 'decision' }]]);
  });

  it('refuses a kind that does not exist before it looks for the site', async () => {
    const setup = setupCaseCommand({});
    await expect(new CommandCaseCommentAdd(setup.command, setup.presenter).execute({ case: '1042', text: 'x', kind: 'idea' })).rejects.toThrow('--kind must be note, decision or problem.');
    expect(setup.resolvedWith).toEqual([]);
  });
});

describe('walde case take', () => {
  it('gives the case to the caller', async () => {
    const setup = setupCaseCommand({ take: caseOf() });
    await new CommandCaseTake(setup.command, setup.presenter).execute({ case: '1042' });
    expect(setup.requests).toEqual([['1042', 'take', {}]]);
    expect(setup.output).toEqual([['presentCaseTaken', caseOf()]]);
  });

  it('says how to take it from another person', async () => {
    const message = 'This case is assigned to another person. Assign it to yourself to take it over.';
    const setup = setupCaseCommand({ take: new WaldeCaseError('already-taken', message) });
    await new CommandCaseTake(setup.command, setup.presenter).execute({ case: '1042' });
    expect(setup.output).toEqual([['presentFailure', { message, hint: 'Assign it with assign({ user }) of the admin SDK.' }]]);
  });
});

describe('walde case reopen', () => {
  it('opens the case again, with the reason', async () => {
    const setup = setupCaseCommand({ reopen: caseOf({ status: 'open' }) });
    await new CommandCaseReopen(setup.command, setup.presenter).execute({ case: '1042', reason: 'The refund did not arrive' });
    expect(setup.requests).toEqual([['1042', 'reopen', { reason: 'The refund did not arrive' }]]);
    expect(setup.output).toEqual([['presentCaseReopened', caseOf({ status: 'open' })]]);
  });
});

describe('walde case delete', () => {
  const RESOLVED = caseOf({ status: 'resolved' });
  const DELETED = { id: CASE_ID, reference: 1042 };

  interface Asked {
    readonly answers: Record<string, Answer>;
    readonly options?: Partial<CommandCaseDeleteOptions>;
    /** What happens at the question. */
    readonly question?: () => boolean;
  }

  async function remove({ answers, options = {}, question = () => true }: Asked): Promise<CaseCommandSetup> {
    const setup = setupCaseCommand(answers, {}, { requestDeleteConfirmation: async () => question() });
    await new CommandCaseDelete(setup.command, setup.presenter).execute({ case: '1042', confirm: false, ...options });
    return setup;
  }

  it('asks, and deletes the case', async () => {
    const setup = await remove({ answers: { get: RESOLVED, delete: DELETED } });
    expect(setup.requests).toEqual([['1042', 'get', {}], ['1042', 'delete', {}]]);
    expect(setup.output).toEqual([['requestDeleteConfirmation', RESOLVED], ['presentCaseDeleted', DELETED]]);
  });

  it('deletes nothing when the answer is no', async () => {
    const setup = await remove({ answers: { get: RESOLVED }, question: () => false });
    expect(setup.requests).toEqual([['1042', 'get', {}]]);
    expect(setup.output.at(-1)).toEqual(['presentCaseNotDeleted']);
  });

  it('deletes nothing when there is no terminal to ask on', async () => {
    const noTerminal = new UserError('Cannot ask');
    await expect(remove({ answers: { get: RESOLVED }, question: () => { throw noTerminal; } })).rejects.toBe(noTerminal);
  });

  it('asks and reads nothing with --confirm', async () => {
    const setup = await remove({ answers: { delete: DELETED }, options: { confirm: true } });
    expect(setup.requests).toEqual([['1042', 'delete', {}]]);
    expect(setup.output).toEqual([['presentCaseDeleted', DELETED]]);
  });

  it('asks about a case that is not resolved too, and passes the refusal on', async () => {
    const message = 'Only a resolved case can be deleted. Resolve it first.';
    const setup = await remove({ answers: { get: caseOf({ status: 'open' }), delete: new WaldeCaseError('not-resolved', message) } });
    expect(setup.output.map(([method]) => method)).toEqual(['requestDeleteConfirmation', 'presentFailure']);
    expect(setup.output.at(-1)).toEqual(['presentFailure', { message, hint: null }]);
  });
});
