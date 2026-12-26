import { WaldeCaseError, WaldeSystemError, WaldeValidationError, WaldeWorkflowError, type StartedExecution } from '@walde.ai/sdk';
import { describe, expect, it } from 'vitest';

import { CommandCaseStart, type CommandCaseStartOptions } from '../command-case-start';
import { caseOf, forbidden, RUN, setupCaseCommand } from './case-command-fakes';

const STARTED: StartedExecution = { executionId: RUN, repeated: false, case: caseOf() };

async function start(answer: unknown, options: Partial<CommandCaseStartOptions> = {}): Promise<ReturnType<typeof setupCaseCommand>> {
  const setup = setupCaseCommand({ 'start-execution': answer });
  await new CommandCaseStart(setup.command, setup.presenter).execute({ case: '1042', workflow: 'refund', json: false, ...options });
  return setup;
}

describe('walde case start', () => {
  it('starts the workflow on the case, with the state and the id of the request', async () => {
    const { requests, output } = await start(STARTED, { state: '{"order":7731}', requestId: 'refund-7731' });
    expect(requests).toEqual([['1042', 'start-execution', { workflow: 'refund', state: { order: 7731 }, requestId: 'refund-7731' }]]);
    expect(output).toEqual([['presentRunStarted', { workflow: 'refund', started: STARTED }]]);
  });

  it('starts with an empty state when none is given, and lets the SDK choose the id of the request', async () => {
    const { requests } = await start(STARTED);
    expect(requests).toEqual([['1042', 'start-execution', { workflow: 'refund', state: {}, requestId: expect.stringMatching(/^[0-9A-Z]{26}$/) }]]);
  });

  it('prints the answer of the SDK as JSON', async () => {
    expect((await start(STARTED, { json: true })).output).toEqual([['presentJson', STARTED]]);
  });

  it('refuses a state that is no JSON object before it looks for the site', async () => {
    const setup = setupCaseCommand({});
    await expect(new CommandCaseStart(setup.command, setup.presenter).execute({ case: '1042', workflow: 'refund', json: false, state: '[]' }))
      .rejects.toThrow('--state must hold a JSON object.');
    expect(setup.resolvedWith).toEqual([]);
  });

  it.each([
    ['a workflow that the site does not have', new WaldeWorkflowError('not-found', 'This site has no workflow "refund".'), 'This site has no workflow "refund".'],
    ['a case that does not exist', new WaldeCaseError('not-found', 'There is no such case.'), "No case #1042 on site 'site-1'."],
    ['a reason that this version does not know', new WaldeValidationError('workflow/some-later-reason: The platform says why.', { statusCode: 409 }), 'The platform says why.'],
  ])('tells %s in the words of the platform', async (_, error, message) => {
    expect((await start(error)).output).toEqual([['presentFailure', { message, hint: null }]]);
  });

  it('tells a member who may start a run', async () => {
    expect((await start(forbidden('home.case.start-execution'))).output).toEqual([['presentFailure', {
      message: 'You do not have permission to perform home.case.start-execution',
      hint: 'Members can list, read and comment. Everything else needs a root user.',
    }]]);
  });

  it('leaves every other failure to the handler of all commands', async () => {
    const lost = new WaldeSystemError('Server error 500', undefined);
    await expect(start(lost)).rejects.toBe(lost);
  });
});
