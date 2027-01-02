import { describe, expect, it } from 'vitest';
import { WaldeCaseError, WaldeNetworkError } from '@walde.ai/sdk';

import { CommandCaseSet, type CommandCaseSetOptions } from '../command-case-set';
import { caseOf, forbidden, setupCaseCommand, type Answer, type CaseCommandSetup } from './case-command-fakes';

const MOVED = caseOf({ status: 'pending', statusReason: 'Waiting for the courier' });
const EDITED = caseOf({ ...MOVED, category: 'orders' });
const UNTOUCHED = { status: false, title: false, category: false, tags: [] };

async function set(answers: Record<string, Answer>, options: Partial<CommandCaseSetOptions>): Promise<CaseCommandSetup> {
  const setup = setupCaseCommand(answers);
  await new CommandCaseSet(setup.command, setup.presenter).execute({ case: '1042', tag: [], ...options });
  return setup;
}

describe('walde case set', () => {
  it('sends the status first and everything else as one change', async () => {
    const setup = await set({ 'set-status': MOVED, edit: EDITED }, {
      title: 'Damaged parcel, second attempt', category: 'orders', tag: ['order=7731', 'note=a=b'], status: 'pending', reason: 'Waiting for the courier',
    });

    expect(setup.requests).toEqual([
      ['1042', 'set-status', { status: 'pending', reason: 'Waiting for the courier' }],
      ['1042', 'edit', { changes: [
        { kind: 'title', title: 'Damaged parcel, second attempt' },
        { kind: 'category', category: 'orders' },
        { kind: 'set-tag', key: 'order', value: '7731' },
        { kind: 'set-tag', key: 'note', value: 'a=b' },
      ] }],
    ]);
    expect(setup.output).toEqual([['presentCaseUpdated', { found: EDITED, changed: { status: true, title: true, category: true, tags: ['order', 'note'] } }]]);
  });

  it('sends one request for one half', async () => {
    const status = await set({ 'set-status': MOVED }, { status: 'in-work' });
    expect(status.requests).toEqual([['1042', 'set-status', { status: 'in-work' }]]);
    expect(status.output).toEqual([['presentCaseUpdated', { found: MOVED, changed: { ...UNTOUCHED, status: true } }]]);

    const title = await set({ edit: EDITED }, { title: 'New' });
    expect(title.requests).toEqual([['1042', 'edit', { changes: [{ kind: 'title', title: 'New' }] }]]);
    expect(title.output).toEqual([['presentCaseUpdated', { found: EDITED, changed: { ...UNTOUCHED, title: true } }]]);
  });

  it('changes nothing when the status is refused', async () => {
    const setup = await set({ 'set-status': new WaldeCaseError('already-resolved', 'This case is resolved. Reopen it first.') }, { title: 'New', status: 'in-work' });

    expect(setup.requests.map(([, op]) => op)).toEqual(['set-status']);
    expect(setup.output).toEqual([['presentFailure', { message: 'This case is resolved. Reopen it first.', hint: null }]]);
  });

  it('says that the status was changed when only the rest is refused', async () => {
    const refused = new WaldeCaseError('unknown-category', 'There is no category "nope".');

    expect((await set({ 'set-status': MOVED, edit: refused }, { category: 'nope', status: 'in-work' })).output).toEqual([
      ['presentFailure', { message: 'There is no category "nope".', hint: 'The status was changed. The title, category and tags were not.' }],
    ]);
    expect((await set({ edit: refused }, { category: 'nope' })).output).toEqual([
      ['presentFailure', { message: 'There is no category "nope".', hint: null }],
    ]);
  });

  it('claims nothing about a change whose answer was lost', async () => {
    const lost = new WaldeNetworkError('Request failed', undefined);
    await expect(set({ 'set-status': MOVED, edit: lost }, { title: 'New', status: 'in-work' })).rejects.toBe(lost);
  });

  it('tells a member who may', async () => {
    expect((await set({ edit: forbidden('home.case.edit') }, { title: 'New' })).output).toEqual([['presentFailure', {
      message: 'You do not have permission to perform home.case.edit',
      hint: 'Members can list, read and comment. Everything else needs a root user.',
    }]]);
  });

  it('names the command that shows the access when the platform names the missing permission', async () => {
    expect((await set({ edit: forbidden('home.case.edit. You need case:update on every project that uses this site.') }, { title: 'New' })).output).toEqual([['presentFailure', {
      message: 'You do not have permission to perform home.case.edit. You need case:update on every project that uses this site.',
      hint: 'See your access with: walde member show',
    }]]);
  });

  it.each<[Partial<CommandCaseSetOptions>, string]>([
    [{}, 'walde case set needs at least one of --title, --category, --tag and --status.'],
    [{ status: 'resolved' }, 'Use walde case resolve or walde case reopen for the others.'],
    [{ status: 'pending' }, '--status pending needs --reason <text>.'],
    [{ title: 'New', reason: 'why' }, '--reason goes with --status pending or --status escalated.'],
    [{ tag: ['order=1', 'order=2'] }, 'The tag "order" is given twice.'],
  ])('refuses %j before it looks for the site', async (options, message) => {
    const setup = setupCaseCommand({});
    await expect(new CommandCaseSet(setup.command, setup.presenter).execute({ case: '1042', tag: [], ...options })).rejects.toThrow(message);
    expect(setup.resolvedWith).toEqual([]);
  });
});
