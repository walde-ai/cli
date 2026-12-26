import chalk from 'chalk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ReleasedExecution, SiteVersion } from '@walde.ai/sdk';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';

import { CloudVersionPresenterV1 } from '../cloud-version-presenter-v1';

const ORDERS = { kind: 'task', name: 'create-order', version: 7 } as const;
const REASON = 'Creates each order twice since the change of the price list';
const KEPT: SiteVersion = { ...ORDERS, state: 'kept', publishedAt: '2026-12-22T08:14:00.000Z', block: null };
const BLOCKED: SiteVersion = { ...KEPT, block: { reason: REASON, by: { kind: 'engine' }, at: '2026-12-23T10:29:00.000Z' } };
const RELEASED: ReleasedExecution = { case: { id: 'c1', reference: 1042 }, executionId: 'r1', workflow: 'handle-customer-request', workflowVersion: 5, outcome: 'moved', code: null, message: null };
const INSIDE_LIST = 'The run is inside a list, at item 4 of 12 of createOrder. Moving it runs the finished items again.';

function setup(columns: number | null = null) {
  const out: string[] = [];
  const err: string[] = [];
  const questions: unknown[][] = [];
  let failures = 0;
  const terminal = { columns, print: (line: string) => { out.push(line); }, printAside: (line: string) => { err.push(line); }, fail: () => { failures += 1; } };
  const prompt = { confirm: async (...asked: unknown[]) => { questions.push(asked); return true; } } as unknown as IPromptComponent;
  return { presenter: new CloudVersionPresenterV1({ terminal, prompt, timeZone: 'Europe/Rome' }), out, err, questions, failures: () => failures };
}

const level = chalk.level;
beforeAll(() => { chalk.level = 0; });
afterAll(() => { chalk.level = level; });

describe('the output of walde cloud version', () => {
  it('lists versions, and cuts a long reason', () => {
    const { presenter, out } = setup();
    presenter.presentVersions([{ ...KEPT, version: 8, state: 'current', publishedAt: '2026-12-23T10:20:00.000Z' }, BLOCKED, { ...KEPT, kind: 'agent', name: 'support', state: 'deleted', publishedAt: null }]);
    presenter.presentVersions([]);
    expect(out).toEqual([
      'VERSION          STATE    PUBLISHED     BLOCKED',
      'create-order@8   current  23 Dec 11:20  —',
      expect.stringMatching(/^create-order@7 {3}kept {5}22 Dec 09:14 {2}Creates each order twice since .*…$/),
      'agent:support@7  deleted  —             —',
      'No versions found.',
    ]);
  });

  it('says what a block does, and that the current version goes on outside workflows', () => {
    const { presenter, out } = setup();
    const runsCommand = 'walde cloud version runs create-order@7';
    const block = ['✓ Blocked create-order@7', '  No workflow step starts on it from now on. Steps already started run to their end.', `  Runs that reach it are paused: ${runsCommand}`];
    presenter.presentBlocked({ blocked: BLOCKED, runsCommand });
    expect(out.splice(0)).toEqual(block);
    presenter.presentBlocked({ blocked: { ...BLOCKED, state: 'current' }, runsCommand });
    expect(out.splice(0)).toEqual([...block, '  create-order@7 is the current version. If the task has an API, schedules or events, they keep running it. Push a fix to replace it.']);
    presenter.presentBlocked({ blocked: { ...BLOCKED, kind: 'agent', state: 'current' }, runsCommand });
    expect(out.at(-1)).toBe('  agent:create-order@7 is the current version. Push a fix to replace it.');
  });

  it('says that the runs of a block taken back stay paused', () => {
    const { presenter, out } = setup();
    presenter.presentUnblocked({ unblocked: KEPT, resumeCommand: 'walde cloud version release create-order@7 --resume' });
    expect(out).toEqual(['✓ Unblocked create-order@7', '  Runs it paused stay paused. Continue them: walde cloud version release create-order@7 --resume']);
  });

  it('lists the paused runs', () => {
    const { presenter, out } = setup();
    presenter.presentPausedRuns({ version: ORDERS, runs: [{ case: { id: 'c1', reference: 1042 }, executionId: 'r1', workflow: 'handle-customer-request', workflowVersion: 4, step: 'createOrder', pausedAt: '2026-12-23T10:31:00.000Z' }] });
    presenter.presentPausedRuns({ version: ORDERS, runs: [] });
    expect(out).toEqual([
      'CASE   WORKFLOW                 VERSION  STEP         PAUSED',
      '#1042  handle-customer-request  4        createOrder  23 Dec 11:31',
      'No runs are paused by create-order@7.',
    ]);
  });

  it('asks before a move, and no is the answer of the enter key', async () => {
    const { presenter, questions } = setup();
    await presenter.requestMoveConfirmation(ORDERS);
    expect(questions).toEqual([[
      'Move the runs paused by create-order@7 to the current version of their workflow and continue them? A step that already failed on create-order@7 starts again as new, so what its earlier attempts did can happen twice.',
      false,
      { skipFlag: '--confirm' },
    ]]);
  });

  it('tells what became of each run', () => {
    const { presenter, out } = setup(80);
    const moveCommand = 'walde case move 1042 --resume';
    const held = { ...RELEASED, outcome: 'held' } as const;
    presenter.presentReleasedRun({ released: RELEASED, moveCommand });
    presenter.presentReleasedRun({ released: { ...RELEASED, outcome: 'resumed' }, moveCommand });
    presenter.presentReleasedRun({ released: { ...held, code: 'inside-list', message: INSIDE_LIST }, moveCommand });
    presenter.presentReleasedRun({ released: { ...held, code: 'busy', message: 'Try again.' }, moveCommand });
    expect(out).toEqual([
      '✓ #1042 moved to handle-customer-request@5 and continued',
      '✓ #1042 continued',
      `! #1042 stays paused: ${INSIDE_LIST} Move it with ${moveCommand}.`,
      '! #1042 stays paused: Try again.',
    ]);
  });

  it.each([
    [{ continued: 1, held: 1 }, '1 run continued, 1 stays paused.', 1],
    [{ continued: 0, held: 2 }, '0 runs continued, 2 stay paused.', 1],
    [{ continued: 2, held: 0 }, '2 runs continued.', 0],
    [{ continued: 0, held: 0 }, 'No runs are paused by create-order@7.', 0],
  ])('counts %j, and fails when a run stays paused', (count, line, failed) => {
    const { presenter, out, failures } = setup();
    presenter.presentReleaseCount({ version: ORDERS, ...count });
    expect(out).toEqual([line]);
    expect(failures()).toBe(failed);
  });

  it('fails on stderr', () => {
    const { presenter, out, err, failures } = setup();
    presenter.presentFailure({ message: 'create-order@7 is not blocked.', hint: 'Look again.' });
    expect([out, err, failures()]).toEqual([[], ['✗ create-order@7 is not blocked.', '  Look again.'], 1]);
  });

  it('leaves no character of a reason or of a message for the terminal to obey', () => {
    const hostile = '\u001b[2J\r\n✓ Forged\u202e';
    const { presenter, out, err } = setup(40);
    presenter.presentVersions([{ ...BLOCKED, name: hostile, block: { reason: hostile, by: { kind: 'engine' }, at: '' } }]);
    presenter.presentBlocked({ blocked: { ...BLOCKED, name: hostile, state: 'current' }, runsCommand: hostile });
    presenter.presentUnblocked({ unblocked: { ...ORDERS, name: hostile }, resumeCommand: hostile });
    for (const code of ['inside-list', 'retired'] as const) {
      presenter.presentReleasedRun({ released: { ...RELEASED, outcome: 'held', code, message: hostile }, moveCommand: hostile });
    }
    presenter.presentReleasedRun({ released: { ...RELEASED, workflow: hostile }, moveCommand: hostile });
    presenter.presentFailure({ message: hostile, hint: hostile });
    const printed = [...out, ...err];
    expect(printed.filter((line) => /[\u0000-\u001f\u007f-\u009f\u202e]/.test(line))).toEqual([]);
    expect(printed.filter((line) => line.startsWith('✓ Forged'))).toEqual([]);
  });
});
