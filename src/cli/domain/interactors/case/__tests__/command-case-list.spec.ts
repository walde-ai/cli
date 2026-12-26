import { describe, expect, it } from 'vitest';
import { WaldeCaseError, WaldeSystemError, WaldeValidationError } from '@walde.ai/sdk';

import type { PresentCasesInput } from '@/cli/domain/ports/presenters/i-case-presenter';

import { CommandCaseList, type CommandCaseListOptions } from '../command-case-list';
import { caseOf, forbidden, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

const NOTHING_MORE = { items: [], nextCursor: '' };

async function list(answers: Record<string, Answer>, options: Partial<CommandCaseListOptions> = {}): Promise<CaseCommandSetup> {
  const setup = setupCaseCommand(answers);
  await new CommandCaseList(setup.command, setup.presenter).execute({ status: [], tag: [], json: false, ...options });
  return setup;
}

const presented = ({ output }: CaseCommandSetup): PresentCasesInput => {
  expect(output.map(([method]) => method)).toEqual(['presentCases']);
  return output[0][1] as PresentCasesInput;
};

describe('walde case list', () => {
  it('asks for fifty cases without a filter', async () => {
    const setup = await list({ list: { items: [caseOf()], nextCursor: '' } }, { siteId: 'site-1', target: 'beta' });

    expect(setup.requests).toEqual([[null, 'list', { limit: 50, cursor: '' }]]);
    expect(setup.resolvedWith).toEqual([expect.objectContaining({ siteId: 'site-1', target: 'beta' })]);
    expect(presented(setup)).toMatchObject({ cases: [caseOf()], filtered: false, nextCommand: null });
  });

  it('sends every filter', async () => {
    const setup = await list({ list: NOTHING_MORE }, {
      status: ['escalated', 'pending'],
      category: 'orders/',
      tag: ['order=7731', 'note=a=b'],
      workflow: 'orders',
      assignee: 'customers:u-1',
      limit: '3',
      cursor: 'c1',
    });

    expect(setup.requests).toEqual([[null, 'list', {
      status: ['escalated', 'pending'],
      category: 'orders/',
      tags: { order: '7731', note: 'a=b' },
      workflow: 'orders',
      assignee: { scope: 'pool', pool: 'customers', userId: 'u-1' },
      limit: 3,
      cursor: 'c1',
    }]]);
    expect(presented(setup)).toMatchObject({ cases: [], filtered: true, nextCommand: null });
  });

  it('asks on after short and empty pages, each time for what is missing', async () => {
    const pages = [
      { items: [caseOf({ reference: 1 })], nextCursor: 'c1' },
      { items: [], nextCursor: 'c2' },
      { items: [caseOf({ reference: 2 }), caseOf({ reference: 3 })], nextCursor: 'c3' },
    ];
    const setup = await list({ list: (_: unknown, before: number) => pages[before] }, { limit: '3' });

    expect(setup.requests.map(([, , members]) => members)).toEqual([
      { limit: 3, cursor: '' },
      { limit: 2, cursor: 'c1' },
      { limit: 2, cursor: 'c2' },
    ]);
    expect(presented(setup).cases.map(({ reference }) => reference)).toEqual([1, 2, 3]);
    expect(presented(setup).nextCommand).toBe('walde case list --limit 3 --cursor c3');
  });

  it('stops after the tenth request, and says how to go on', async () => {
    const setup = await list({ list: (_: unknown, before: number) => ({ items: [], nextCursor: `c${before + 1}` }) }, { tag: ['order=1'] });

    expect(setup.requests).toHaveLength(10);
    expect(presented(setup)).toMatchObject({ cases: [], filtered: true, nextCommand: 'walde case list --tag order=1 --cursor c10' });
  });

  it('repeats the filters and the site in the next command, quoted for the shell', async () => {
    const setup = await list({ list: { items: [caseOf()], nextCursor: 'c1' } }, {
      status: ['escalated', 'pending'],
      category: 'orders/new',
      tag: ["customer=Anna's $(echo x)"],
      workflow: 'orders',
      assignee: 'me',
      limit: '1',
      siteId: 'site-1',
      target: 'beta',
      stage: 'gamma',
    });

    expect(presented(setup).nextCommand).toBe(
      "walde case list --status escalated --status pending --category orders/new --tag 'customer=Anna'\\''s $(echo x)' --workflow orders --assignee me --limit 1 --site-id site-1 --target beta --stage gamma --cursor c1",
    );
  });

  it('names the people who have a case, asked for once', async () => {
    const giulia = { scope: 'walde', userId: 'u-giulia' } as const;
    const gone = { scope: 'walde', userId: 'u-gone' } as const;
    const anna = { scope: 'pool', pool: 'customers', userId: 'u-anna' } as const;
    const items = [giulia, gone, anna].map((user) => caseOf({ assignee: { kind: 'user', user } }));

    const setup = await list({ list: { items, nextCursor: '' }, people: { items: [{ user: giulia, name: 'Giulia Rossi' }] } });

    expect(setup.requests.map(([, op]) => op)).toEqual(['list', 'people']);
    expect([giulia, gone, anna].map(presented(setup).nameOf)).toEqual(['Giulia Rossi', 'u-gone', 'customers:u-anna']);
  });

  it('prints ids when the names cannot be read, and does not ask for them when nobody has a case', async () => {
    const user = { scope: 'walde', userId: 'u-giulia' } as const;
    const unnamed = await list({ list: { items: [caseOf({ assignee: { kind: 'user', user } })], nextCursor: '' }, people: new WaldeSystemError('down', undefined) });
    expect(presented(unnamed).nameOf(user)).toBe('u-giulia');

    const nobody = await list({ list: { items: [caseOf()], nextCursor: '' } });
    expect(nobody.requests.map(([, op]) => op)).toEqual(['list']);
  });

  it('prints the cases and the cursor as JSON, also when the search is not finished', async () => {
    const setup = await list({ list: (_: unknown, before: number) => ({ items: [], nextCursor: `c${before + 1}` }) }, { json: true });

    expect(setup.output).toEqual([['presentJson', { items: [], nextCursor: 'c10' }]]);
  });

  it.each<[Partial<CommandCaseListOptions>, string]>([
    [{ status: ['closed'] }, '--status must be open'],
    [{ tag: ['order'] }, '--tag takes <key=value>'],
    [{ tag: ['order=1', 'order=2'] }, 'The tag "order" is given twice.'],
    [{ assignee: 'Giulia Rossi' }, '--assignee must be me'],
    [{ limit: '101' }, '--limit must be an integer from 1 to 100.'],
  ])('refuses %j before it looks for the site', async (options, message) => {
    const setup = setupCaseCommand({});
    const refused = new CommandCaseList(setup.command, setup.presenter).execute({ status: [], tag: [], json: false, ...options });

    await expect(refused).rejects.toThrow(message);
    expect(setup.resolvedWith).toEqual([]);
  });
});

describe('a failure of a walde case command', () => {
  it.each([
    ['a refusal under case/', new WaldeCaseError('invalid-request', '"cursor" belongs to other filters.'), { message: '"cursor" belongs to other filters.', hint: null }],
    ['a missing permission', forbidden('home.case.list'), {
      message: 'You do not have permission to perform home.case.list',
      hint: 'Members can list, read and comment. Everything else needs a root user.',
    }],
    ['a 403 that is not about a role', Object.assign(forbidden(''), { message: 'Forbidden' }), { message: 'Forbidden', hint: null }],
    ['an unknown site', new WaldeValidationError('site/not-found: There is no site "site-1".', { statusCode: 404 }), { message: 'There is no site "site-1".', hint: null }],
    ['a reason of a newer platform', new WaldeValidationError('case/too-late: Not any more.', { statusCode: 409 }), { message: 'Not any more.', hint: null }],
  ])('tells %s in the words of the platform', async (_, error, failure) => {
    expect((await list({ list: error })).output).toEqual([['presentFailure', failure]]);
  });

  it('leaves every other failure to the handler of all commands', async () => {
    const lost = new WaldeSystemError('Server error 500', undefined);
    await expect(list({ list: lost })).rejects.toBe(lost);
  });
});
