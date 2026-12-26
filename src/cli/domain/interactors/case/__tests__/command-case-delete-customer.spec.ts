import { describe, expect, it } from 'vitest';
import { WaldeCaseError, type WaldeCase } from '@walde.ai/sdk';

import { CommandCaseDeleteCustomer, type CommandCaseDeleteCustomerOptions } from '../command-case-delete-customer';
import { caseOf, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

const ANNA = 'anna@example.com';
const ID = '01KD9V7R4T2B8M5X1C6N3Q0WHZ';
const STARTED = { id: ID };

const withRun = (state: WaldeCase['latestExecution']['state']): WaldeCase => caseOf({ latestExecution: { ...caseOf().latestExecution, state } });

interface Asked {
  readonly answers: Record<string, Answer>;
  readonly options?: Partial<CommandCaseDeleteCustomerOptions>;
  readonly agreed?: boolean;
}

describe('walde case delete-customer', () => {
  async function run({ answers, options = { identifier: ANNA }, agreed = true }: Asked): Promise<CaseCommandSetup> {
    const setup = setupCaseCommand(answers, {}, { requestDeleteCustomerConfirmation: async () => agreed });
    await new CommandCaseDeleteCustomer(setup.command, setup.presenter).execute({ confirm: false, ...options });
    return setup;
  }

  it('counts the cases to the last page and those with an active run, asks, and starts the deletion', async () => {
    const pages = [
      { items: [withRun('succeeded'), withRun('paused')], nextCursor: 'c1' },
      { items: [], nextCursor: 'c2' },
      { items: [withRun('cancelled')], nextCursor: '' },
    ];
    const { requests, output } = await run({ answers: { list: (_: unknown, before: number) => pages[before], 'delete-customer': STARTED } });

    const requester = { external: ANNA };
    expect(requests).toEqual([
      ...['', 'c1', 'c2'].map((cursor) => [null, 'list', { requester, limit: 100, cursor }]),
      [null, 'delete-customer', { requester }],
    ]);
    expect(output).toEqual([
      ['requestDeleteCustomerConfirmation', { customer: ANNA, cases: 3, activeRuns: 1 }],
      ['presentCustomerDeletionStarted', { cases: 3, statusCommand: `walde case delete-customer --status ${ID}` }],
    ]);
  });

  it('deletes nothing when the answer is no', async () => {
    const { requests, output } = await run({ answers: { list: { items: [caseOf()], nextCursor: '' } }, agreed: false });
    expect(requests).toHaveLength(1);
    expect(output.at(-1)).toEqual(['presentCaseNotDeleted']);
  });

  it('deletes without a question with --confirm, and names the same site in the next command', async () => {
    const options = { user: 'customers:u-1', confirm: true, siteId: 'site-1', stage: 'beta' };
    const { requests, output } = await run({ answers: { list: { items: [caseOf()], nextCursor: '' }, 'delete-customer': STARTED }, options });
    expect(requests.at(-1)).toEqual([null, 'delete-customer', { requester: { scope: 'pool', pool: 'customers', userId: 'u-1' } }]);
    expect(output).toEqual([
      ['presentCustomerDeletionStarted', { cases: 1, statusCommand: `walde case delete-customer --status ${ID} --site-id site-1 --stage beta` }],
    ]);
  });

  it('starts nothing when nobody with this identifier has opened a case', async () => {
    const { requests, output } = await run({ answers: { list: { items: [], nextCursor: '' } }, options: { identifier: 'Anna@example.com', confirm: true } });
    expect(requests).toHaveLength(1);
    expect(output).toEqual([['presentNoCasesOfCustomer', 'Anna@example.com']]);
  });

  it('shows how far a deletion is, or that the platform does not know it', async () => {
    const deletion = { id: ID, state: 'running', found: 3, deleted: 1, requestedAt: '2026-12-27T10:20:00.000Z', completedAt: null };
    const known = await run({ answers: { 'customer-deletion': deletion }, options: { status: ID } });
    expect(known.requests).toEqual([[null, 'customer-deletion', { id: ID }]]);
    expect(known.output).toEqual([['presentCustomerDeletion', deletion]]);

    const message = 'This deletion does not exist.';
    const unknown = await run({ answers: { 'customer-deletion': new WaldeCaseError('deletion-not-found', message) }, options: { status: ID } });
    expect(unknown.output).toEqual([['presentFailure', { message, hint: null }]]);
  });

  it.each<[Partial<CommandCaseDeleteCustomerOptions>, string]>([
    [{}, 'Give an identifier or --user <pool>:<user id>.'],
    [{ status: ID, identifier: ANNA }, '--status shows a deletion that has started, so it takes no identifier, no --user and no --confirm.'],
    [{ status: ID, user: 'customers:u-1' }, '--status shows a deletion that has started, so it takes no identifier, no --user and no --confirm.'],
    [{ status: ID, confirm: true }, '--status shows a deletion that has started, so it takes no identifier, no --user and no --confirm.'],
  ])('refuses %j before it looks for the site', async (options, message) => {
    const setup = setupCaseCommand({});
    await expect(new CommandCaseDeleteCustomer(setup.command, setup.presenter).execute({ confirm: false, ...options })).rejects.toThrow(message);
    expect(setup.resolvedWith).toEqual([]);
  });
});
