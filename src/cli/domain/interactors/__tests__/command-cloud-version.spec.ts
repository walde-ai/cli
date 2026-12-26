import { describe, expect, it } from 'vitest';
import { WaldeWorkflowError, type BlockedExecution, type ReleasedExecution, type SiteVersion } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ICloudVersionPresenter } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';

import { setupCaseCommand, type Answer, type CaseCommandSetup } from '../case/__tests__/case-command-fakes';
import { CommandCloudVersionBlock } from '../command-cloud-version-block';
import { CommandCloudVersionList } from '../command-cloud-version-list';
import { CommandCloudVersionRelease, type CommandCloudVersionReleaseOptions } from '../command-cloud-version-release';
import { CommandCloudVersionRuns } from '../command-cloud-version-runs';
import { CommandCloudVersionUnblock } from '../command-cloud-version-unblock';

const ORDERS = { kind: 'task', name: 'create-order', version: 7 } as const;
const KEPT: SiteVersion = { ...ORDERS, state: 'kept', publishedAt: '2026-12-22T08:14:00.000Z', block: null };
const RUN: BlockedExecution = { case: { id: 'c1', reference: 1042 }, executionId: 'r1', workflow: 'refund', workflowVersion: 4, step: 'createOrder', pausedAt: '2026-12-23T10:31:00.000Z' };
const released = (reference: number, changed: Partial<ReleasedExecution> = {}): ReleasedExecution => ({
  ...{ case: { id: `c${reference}`, reference }, executionId: `r${reference}`, workflow: 'refund', workflowVersion: 5 }, outcome: 'moved', code: null, message: null, ...changed,
});

type Setup = Omit<CaseCommandSetup, 'presenter'> & { readonly presenter: ICloudVersionPresenter };

/** The recording presenter of the case commands takes every method, so it stands for this one too. */
function setup(answers: Record<string, Answer>, confirm: () => boolean = () => true): Setup {
  const { presenter, ...rest } = setupCaseCommand(answers, {}, { requestMoveConfirmation: async () => confirm() });
  return { ...rest, presenter: presenter as unknown as ICloudVersionPresenter };
}

describe('walde cloud version list', () => {
  it('reads all pages of what the filters name', async () => {
    const newer = { ...KEPT, version: 8 };
    const { command, presenter, requests, output } = setup({
      'list-versions': ({ cursor }: Record<string, unknown>) => (cursor === '' ? { items: [newer], nextCursor: 'c1' } : { items: [KEPT], nextCursor: '' }),
    });
    const list = new CommandCloudVersionList(command, presenter);
    await list.execute({ name: 'create-order', blocked: true, json: false });
    await list.execute({ blocked: false, json: true });

    expect(requests.map(([, , members]) => members)).toEqual([
      { name: 'create-order', blocked: true, cursor: '' }, { name: 'create-order', blocked: true, cursor: 'c1' }, { cursor: '' }, { cursor: 'c1' },
    ]);
    expect(output).toEqual([['presentVersions', [newer, KEPT]], ['presentJson', { items: [newer, KEPT] }]]);
  });
});

describe('walde cloud version block and unblock', () => {
  it('block a version, and name the command for its runs on the same site', async () => {
    const blocked: SiteVersion = { ...KEPT, block: { reason: 'Wrong', by: { kind: 'engine' }, at: '2026-12-23T10:29:00.000Z' } };
    const { command, presenter, requests, output, resolvedWith } = setup({ block: blocked });
    await new CommandCloudVersionBlock(command, presenter).execute({ version: 'create-order@7', reason: 'Wrong', target: 'beta stage' });
    expect(resolvedWith).toEqual([{ target: 'beta stage' }]);
    expect(requests).toEqual([[null, 'block', { ...ORDERS, reason: 'Wrong' }]]);
    expect(output).toEqual([['presentBlocked', { blocked, runsCommand: "walde cloud version runs create-order@7 --target 'beta stage'" }]]);
  });

  it('take a block back, and name the command that continues its runs', async () => {
    const { command, presenter, requests, output } = setup({ unblock: KEPT });
    await new CommandCloudVersionUnblock(command, presenter).execute({ version: 'create-order@7' });
    expect(requests).toEqual([[null, 'unblock', ORDERS]]);
    expect(output).toEqual([['presentUnblocked', { unblocked: KEPT, resumeCommand: 'walde cloud version release create-order@7 --resume' }]]);
  });

  it('tell a refusal in the words of the platform, and ask it nothing about a text that names no version', async () => {
    const message = 'create-order@7 is not blocked.';
    const refused = setup({ unblock: new WaldeWorkflowError('version-not-blocked', message) });
    await new CommandCloudVersionUnblock(refused.command, refused.presenter).execute({ version: 'create-order@7' });
    expect(refused.output).toEqual([['presentFailure', { message, hint: null }]]);

    const { command, presenter, requests } = setup({});
    await expect(new CommandCloudVersionBlock(command, presenter).execute({ version: 'create-order', reason: 'Wrong' })).rejects.toThrow(UserError);
    expect(requests).toEqual([]);
  });
});

describe('walde cloud version runs', () => {
  it('reads all pages', async () => {
    const answer = (_: unknown, before: number) => ({ items: [RUN], nextCursor: before % 2 === 0 ? 'c1' : '' });
    const { command, presenter, requests, output } = setup({ blocked: answer });
    const runs = new CommandCloudVersionRuns(command, presenter);
    await runs.execute({ version: 'create-order@7', json: false });
    await runs.execute({ version: 'create-order@7', json: true });
    expect(requests.slice(0, 2).map(([, , members]) => members)).toEqual([{ ...ORDERS, cursor: '' }, { ...ORDERS, cursor: 'c1' }]);
    expect(output).toEqual([['presentPausedRuns', { version: ORDERS, runs: [RUN, RUN] }], ['presentJson', { items: [RUN, RUN] }]]);
  });
});

describe('walde cloud version release', () => {
  const release = async (answers: Record<string, Answer>, options: Partial<CommandCloudVersionReleaseOptions>, confirm?: () => boolean): Promise<Setup> => {
    const all = setup(answers, confirm);
    await new CommandCloudVersionRelease(all.command, all.presenter).execute({ version: 'create-order@7', move: false, resume: false, confirm: false, ...options });
    return all;
  };

  it('asks, moves the runs of every page, and goes on past one that stays paused', async () => {
    const held = released(1047, { outcome: 'held', code: 'inside-list', message: 'The run is inside a list.' });
    const { requests, output } = await release({ 'release-blocked': (_: unknown, before: number) => (before === 0 ? { items: [released(1042), held], nextCursor: 'c1' } : { items: [released(1050)], nextCursor: '' }) }, { move: true, siteId: 'site-1' });
    expect(requests).toEqual([[null, 'release-blocked', { ...ORDERS, mode: 'move', cursor: '' }], [null, 'release-blocked', { ...ORDERS, mode: 'move', cursor: 'c1' }]]);
    const moveCommand = (reference: number): string => `walde case move ${reference} --resume --site-id site-1`;
    expect(output).toEqual([
      ['requestMoveConfirmation', ORDERS],
      ['presentReleasedRun', { released: released(1042), moveCommand: moveCommand(1042) }],
      ['presentReleasedRun', { released: held, moveCommand: moveCommand(1047) }],
      ['presentReleasedRun', { released: released(1050), moveCommand: moveCommand(1050) }],
      ['presentReleaseCount', { version: ORDERS, continued: 2, held: 1 }],
    ]);
  });

  it('changes nothing when the answer is no, or when there is no terminal to ask on', async () => {
    const { requests, output } = await release({}, { move: true }, () => false);
    expect(requests).toEqual([]);
    expect(output.at(-1)).toEqual(['presentNoRunMoved']);

    const noTerminal = new UserError('Cannot ask');
    await expect(release({}, { move: true }, () => { throw noTerminal; })).rejects.toBe(noTerminal);
  });

  it('asks nothing with --confirm, nor before a resume', async () => {
    const answers = { 'release-blocked': { items: [], nextCursor: '' } };
    for (const options of [{ move: true, confirm: true }, { resume: true }]) {
      const { requests, output } = await release(answers, options);
      expect(requests).toEqual([[null, 'release-blocked', { ...ORDERS, mode: options.resume ? 'resume' : 'move', cursor: '' }]]);
      expect(output).toEqual([['presentReleaseCount', { version: ORDERS, continued: 0, held: 0 }]]);
    }
  });

  it.each([{}, { move: true, resume: true }])('takes exactly one of the two ways: %j', async (options) => {
    const { requests, output } = await release({}, options);
    expect(requests).toEqual([]);
    expect(output).toEqual([['presentFailure', { message: 'Pass --move or --resume.', hint: null }]]);
  });

  it('keeps what it told when a later page is refused', async () => {
    const message = 'create-order@7 is blocked.';
    const { output } = await release({ 'release-blocked': (_: unknown, before: number) => (before === 0 ? { items: [released(1042, { outcome: 'resumed' })], nextCursor: 'c1' } : new WaldeWorkflowError('version-blocked', message)) }, { resume: true });
    expect(output.map(([method]) => method)).toEqual(['presentReleasedRun', 'presentFailure']);
  });
});
