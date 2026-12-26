import { describe, expect, it } from 'vitest';
import { WaldeCaseError, type WaldeCase } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

import { CommandCaseResolve, type CommandCaseResolveOptions } from '../command-case-resolve';
import { caseOf, executionOf, RUN, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

type RunState = WaldeCase['latestExecution']['state'];

const withRun = (state: RunState, executionId: string = RUN): WaldeCase => caseOf({ latestExecution: { ...caseOf().latestExecution, state, executionId } });

interface Asked {
  readonly answers: Record<string, Answer>;
  readonly options?: Partial<CommandCaseResolveOptions>;
  /** What happens at the question. */
  readonly question?: () => boolean;
}

async function resolve({ answers, options = {}, question = () => true }: Asked): Promise<CaseCommandSetup> {
  const setup = setupCaseCommand({ execution: executionOf(), ...answers }, {}, { requestResolveConfirmation: async () => question() });
  await new CommandCaseResolve(setup.command, setup.presenter).execute({ case: '1042', resolution: 'completed', confirm: false, ...options });
  return setup;
}

const methods = ({ output }: CaseCommandSetup): readonly string[] => output.map(([method]) => method);

describe('walde case resolve', () => {
  it.each<RunState>(['succeeded', 'failed', 'cancelled'])('asks nothing when the run has %s', async (state) => {
    const setup = await resolve({ answers: { get: withRun(state), resolve: withRun(state) }, options: { note: 'Refunded by hand' } });

    expect(setup.requests).toEqual([
      ['1042', 'get', {}],
      ['1042', 'execution', { executionId: RUN }],
      ['1042', 'resolve', { resolution: 'completed', note: 'Refunded by hand', activeExecutionId: null }],
    ]);
    expect(setup.output).toEqual([['presentCaseResolved', { resolved: withRun(state), resolution: 'completed', runCancelled: false }]]);
  });

  it.each<RunState>(['pending', 'running', 'waiting', 'paused'])('asks before it cancels a run that is %s', async (state) => {
    const setup = await resolve({ answers: { get: withRun(state), resolve: withRun('cancelled') } });

    expect(setup.requests.at(-1)).toEqual(['1042', 'resolve', { resolution: 'completed', activeExecutionId: RUN }]);
    expect(setup.output).toEqual([
      ['requestResolveConfirmation', withRun(state)],
      ['presentCaseResolved', { resolved: withRun('cancelled'), resolution: 'completed', runCancelled: true }],
    ]);
  });

  it('changes nothing when the answer is no', async () => {
    const setup = await resolve({ answers: { get: withRun('running') }, question: () => false });

    expect(setup.requests.map(([, op]) => op)).toEqual(['get', 'execution']);
    expect(methods(setup)).toEqual(['requestResolveConfirmation', 'presentCaseNotResolved']);
  });

  it('changes nothing when there is no terminal to ask on', async () => {
    const noTerminal = new UserError('Cannot ask');
    const question = (): never => { throw noTerminal; };
    await expect(resolve({ answers: { get: withRun('running') }, question })).rejects.toBe(noTerminal);
  });

  it('asks nothing with --confirm', async () => {
    const setup = await resolve({ answers: { get: withRun('running'), resolve: withRun('cancelled') }, options: { confirm: true } });
    expect(setup.requests.at(-1)).toEqual(['1042', 'resolve', { resolution: 'completed', activeExecutionId: RUN }]);
    expect(methods(setup)).toEqual(['presentCaseResolved']);
  });

  it.each([false, true])('cancels no run that started after the case was read, with --confirm: %j', async (confirm) => {
    const message = 'Another run of this case is active now. Look at the case again before you resolve it.';
    const setup = await resolve({ answers: { get: withRun('failed'), resolve: new WaldeCaseError('execution-active', message) }, options: { confirm } });
    expect(setup.requests.map(([, op]) => op)).toEqual(['get', 'execution', 'resolve']);
    expect(setup.requests.at(-1)).toEqual(['1042', 'resolve', { resolution: 'completed', activeExecutionId: null }]);
    expect(setup.output).toEqual([['presentFailure', { message, hint: null }]]);
  });

  it('names no run to a platform that would refuse the name, and tells that it cancelled one that started since', async () => {
    const { latestSeq: _, ...execution } = executionOf();
    const setup = await resolve({ answers: { get: withRun('cancelled', 'before'), execution, resolve: withRun('cancelled', 'after') } });
    expect(setup.requests.at(-1)?.[2]).toStrictEqual({ resolution: 'completed' });
    expect(setup.output).toEqual([['presentCaseResolved', expect.objectContaining({ runCancelled: true })]]);
  });

  it('passes a refusal on, such as of a platform that cannot cancel runs', async () => {
    const refused = new WaldeCaseError('execution-active', 'A run of this case is active.');
    const setup = await resolve({ answers: { get: withRun('running'), resolve: refused }, options: { confirm: true } });
    expect(setup.output).toEqual([['presentFailure', { message: 'A run of this case is active.', hint: null }]]);
  });

  it('refuses an outcome that does not exist before it looks for the site', async () => {
    await expect(resolve({ answers: {}, options: { resolution: 'done' } })).rejects.toThrow('--resolution must be completed, duplicate, cancelled or no-action.');
  });
});
