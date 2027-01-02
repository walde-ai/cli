import chalk from 'chalk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CaseAuthor, WaldeCase, WaldeCaseAttempt, WaldeCaseEvent, WaldeCaseExecution, WaldeCaseFile } from '@walde.ai/sdk';

import type { ConfirmOptions, IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { NameOfCaseUser, PresentCaseInput, PresentCaseStepInput } from '@/cli/domain/ports/presenters/i-case-presenter';
import { columnsOf } from '@/cli/domain/utils/terminal-lines';

import { CasePresenterV1 } from '../case-presenter-v1';

const RUN = '01KD5T7Q2N5K7J9M1P3R5T7V9X';
const CASE_ID = '01KD5T7Q2M8Z4V6N3X9R1C0WBH';
const GIULIA = { scope: 'walde', userId: 'u-giulia' } as const;
const BY_GIULIA: CaseAuthor = { kind: 'user', user: GIULIA, name: 'Giulia Rossi' };
const NAMES: NameOfCaseUser = (user) => (user.scope === 'pool' ? `${user.pool}:${user.userId}` : 'Giulia Rossi');

interface Setup {
  readonly presenter: CasePresenterV1;
  /** The lines of stdout. */
  readonly out: string[];
  readonly err: string[];
  readonly questions: { readonly message: string; readonly preset: boolean; readonly options?: ConfirmOptions }[];
  readonly failures: () => number;
}

function setup(columns: number | null = null): Setup {
  const out: string[] = [];
  const err: string[] = [];
  const questions: Setup['questions'] = [];
  let failures = 0;
  const prompt = {
    confirm: async (message: string, preset: boolean, options?: ConfirmOptions) => {
      questions.push({ message, preset, options });
      return true;
    },
  } as unknown as IPromptComponent;
  const terminal = {
    columns,
    print: (line: string) => { out.push(line); },
    printAside: (line: string) => { err.push(line); },
    fail: () => { failures += 1; },
  };
  return { presenter: new CasePresenterV1({ terminal, prompt, timeZone: 'Europe/Rome' }), out, err, questions, failures: () => failures };
}

const lines = (text: string): readonly string[] => text.replace(/^\n/, '').replace(/\n *$/, '').split('\n');

function caseOf(changed: Partial<WaldeCase> = {}): WaldeCase {
  return {
    id: CASE_ID,
    reference: 1042,
    siteId: 'site-1',
    title: 'Damaged parcel',
    category: 'complaints',
    status: 'escalated',
    statusReason: 'The owner has been notified and must take over',
    statusSince: '2026-12-27T09:14:03.000Z',
    resolution: null,
    resolvedAt: null,
    assignee: { kind: 'nobody' },
    requester: { kind: 'external', identifier: 'anna@example.com' },
    tags: { order: '7731' },
    latestExecution: { executionId: RUN, workflow: 'handle-customer-request', state: 'succeeded', ending: 'end', startedAt: '2026-12-27T09:13:55.000Z' },
    openedAt: '2026-12-27T09:13:55.000Z',
    updatedAt: '2026-12-27T09:14:03.000Z',
    ...changed,
  };
}

const EXECUTION: WaldeCaseExecution = {
  id: RUN,
  workflow: 'handle-customer-request',
  version: 4,
  status: 'succeeded',
  current: null,
  operations: ['restore'],
  latestSeq: 12,
  startedAt: '2026-12-27T09:13:55.000Z',
  updatedAt: '2026-12-27T09:14:03.000Z',
};

function attemptOf(changed: Partial<WaldeCaseAttempt> = {}): WaldeCaseAttempt {
  return {
    id: `${RUN}.notifyOwner.7.0.1`,
    step: 'notifyOwner',
    entry: 7,
    iteration: 0,
    iterations: null,
    attempt: 2,
    kind: 'task',
    runId: null,
    status: 'succeeded',
    workflowVersion: 4,
    task: { name: 'notify-owner', version: 3 },
    hasInput: true,
    hasOutput: true,
    error: null,
    retryAt: null,
    startedAt: '2026-12-27T09:14:01.000Z',
    endedAt: '2026-12-27T09:14:02.000Z',
    runtime: null,
    logs: null,
    droppedPosts: [],
    question: null,
    ...changed,
  };
}

const FAILED = attemptOf({
  attempt: 1,
  status: 'failed',
  hasOutput: false,
  error: { code: 'step/failed', message: 'The mail server did not answer' },
  startedAt: '2026-12-27T09:13:59.000Z',
  endedAt: '2026-12-27T09:14:00.000Z',
});

const FILE: WaldeCaseFile = {
  id: '9f2c4be1a07d43d6b8e5f1c20a7734de',
  name: 'Rechnung.pdf',
  contentType: 'application/pdf',
  sizeBytes: 183204,
  attachedAt: '2026-12-27T09:14:00.000Z',
  author: BY_GIULIA,
};

const level = chalk.level;
beforeAll(() => { chalk.level = 0; });
afterAll(() => { chalk.level = level; });

describe('list', () => {
  it('prints a table and the command for more', () => {
    const { presenter, out } = setup();
    presenter.presentCases({
      cases: [
        caseOf(),
        caseOf({ reference: 1039, title: 'Flour for the Christmas orders', category: 'orders/new', status: 'pending', statusReason: 'Waiting for Molino Rossi', statusSince: '2026-12-26T17:02:00.000Z', assignee: { kind: 'execution', executionId: RUN } }),
        caseOf({ reference: 1031, title: 'Invoice without VAT number', category: null, status: 'open', statusReason: null, statusSince: '2026-12-22T08:40:00.000Z', assignee: { kind: 'user', user: GIULIA } }),
      ],
      filtered: true,
      nextCommand: 'walde case list --limit 3 --cursor c1',
      nameOf: NAMES,
    });

    expect(out).toEqual(lines(`
CASE   TITLE                         STATUS     SINCE         ASSIGNEE      CATEGORY    REASON
#1042  Damaged parcel                escalated  27 Dec 10:14  nobody        complaints  The owner has been notified and must ta…
#1039  Flour for the Christmas ord…  pending    26 Dec 18:02  the run       orders/new  Waiting for Molino Rossi
#1031  Invoice without VAT number    open       22 Dec 09:40  Giulia Rossi  —           —

More cases: walde case list --limit 3 --cursor c1
    `));
  });

  it.each([
    [false, null, ['No cases found.']],
    [true, null, ['No cases match these filters.']],
    [true, 'walde case list --cursor c10', ['No cases found so far, and the search is not finished.', 'More cases: walde case list --cursor c10']],
  ])('says why there is nothing (filtered: %s, next: %s)', (filtered, nextCommand, expected) => {
    const { presenter, out, failures } = setup();
    presenter.presentCases({ cases: [], filtered, nextCommand, nameOf: NAMES });
    expect(out).toEqual(expected);
    expect(failures()).toBe(0);
  });

  it('keeps the columns in line behind an emoji, and the command on one line of a narrow terminal', () => {
    const wide = setup();
    wide.presenter.presentCases({ cases: [caseOf({ title: '\u{1f4e6} parcel' }), caseOf()], filtered: false, nextCommand: null, nameOf: NAMES });
    const before = wide.out.slice(1).map((row) => columnsOf(row.slice(0, row.indexOf('escalated'))));
    expect(new Set(before).size).toBe(1);

    const narrow = setup(40);
    const nextCommand = `walde case list --cursor ${'x'.repeat(100)}`;
    narrow.presenter.presentCases({ cases: [], filtered: false, nextCommand, nameOf: NAMES });
    expect(narrow.out.at(-1)).toBe(`More cases: ${nextCommand}`);
  });
});

describe('show', () => {
  const show = (changed: Partial<PresentCaseInput> = {}): readonly string[] => {
    const { presenter, out } = setup();
    presenter.presentCase({ found: caseOf(), execution: EXECUTION, reached: { step: 'escalateComplaint', attempt: 1, status: 'succeeded' }, nameOf: NAMES, ...changed });
    return out;
  };
  const field = (name: string, output: readonly string[]): string | undefined => output.find((line) => line.startsWith(name));

  it('prints the case and its latest run', () => {
    expect(show()).toEqual(lines(`
#1042 Damaged parcel

Status       escalated since 27 Dec 2026, 10:14
Reason       The owner has been notified and must take over
Assignee     nobody
Category     complaints
Tags         order=7731
Requester    anna@example.com
Opened       27 Dec 2026, 10:13
Updated      27 Dec 2026, 10:14
Run          handle-customer-request version 4 · succeeded · started 27 Dec 2026, 10:13
Step         escalateComplaint · succeeded
Id           ${CASE_ID}
    `));
  });

  it('leaves out what is absent, except who has the case and its category', () => {
    const bare = show({ found: caseOf({ statusReason: null, category: null, tags: {}, requester: { kind: 'none' } }) });
    expect(bare.map((line) => line.split(' ')[0])).toEqual(['#1042', '', 'Status', 'Assignee', 'Category', 'Opened', 'Updated', 'Run', 'Step', 'Id']);
    expect(field('Category', bare)).toBe('Category     —');
  });

  it('prints the outcome of a resolved case, people by name, and one line per tag', () => {
    const resolved = show({ found: caseOf({
      status: 'resolved', resolution: 'completed', statusReason: 'Refunded by hand', assignee: { kind: 'user', user: GIULIA },
      requester: { kind: 'user', user: { scope: 'pool', pool: 'customers', userId: 'u-1' } }, tags: { order: '7731, vip=yes', region: 'north' },
    }) });
    expect(resolved).toEqual(expect.arrayContaining([
      'Status       resolved as completed since 27 Dec 2026, 10:14',
      'Reason       Refunded by hand',
      'Assignee     Giulia Rossi',
      'Tags         order=7731, vip=yes',
      '             region=north',
      'Requester    customers:u-1',
    ]));
  });

  it.each<[PresentCaseInput['reached'], WaldeCaseExecution['status'], string | undefined]>([
    [{ step: 'createOrder', attempt: 2, status: 'running' }, 'running', 'Step         createOrder · running, attempt 2'],
    [{ step: 'createOrder', attempt: 1, status: 'timed-out' }, 'failed', 'Step         createOrder · timed out'],
    [{ step: 'createOrder', attempt: 2, status: 'cancelled' }, 'cancelled', 'Step         createOrder · cancelled, attempt 2'],
    [{ step: 'createOrder', attempt: 0, status: 'none' }, 'running', 'Step         createOrder · not started yet'],
    [null, 'pending', 'Step         not started yet'],
    [null, 'succeeded', undefined],
  ])('prints the step %j of a run that is %s', (reached, status, line) => {
    expect(field('Step', show({ reached, execution: { ...EXECUTION, status } }))).toBe(line);
  });

  it.each([
    [2_410_000, 'Cost         2.41 c'],
    [4_999, 'Cost         <0.01 c'],
    [0, 'Cost         0.00 c'],
  ])('prints a cost of %d micro-credits', (totalMicroCredits, line) => {
    const cost = { totalMicroCredits, modelMicroCredits: 0, computeMicroCredits: 0 };
    expect(field('Cost', show({ execution: { ...EXECUTION, cost } }))).toBe(line);
  });

  it('prints what the case knows of its run for a caller who may not read runs', () => {
    const output = show({ execution: null, reached: null });
    expect(field('Run', output)).toBe('Run          handle-customer-request · succeeded · started 27 Dec 2026, 10:13');
    expect(field('Step', output)).toBeUndefined();
  });
});

describe('events', () => {
  const eventOf = (type: string, at: string, payload: Record<string, unknown>, changed: Partial<WaldeCaseEvent> = {}): WaldeCaseEvent => ({
    id: at, type, at, payload, channel: 'activity', author: { kind: 'engine' }, source: null, retracted: false, ...changed,
  });
  const note = eventOf('CommentAdded', '2026-12-27T10:02:41.000Z', { kind: 'note', text: 'Called the customer.\nShe wants a refund.' }, { author: BY_GIULIA });

  it('prints the header, the days, and the text of a comment below its line', () => {
    const { presenter, out } = setup();
    presenter.presentTimeline(caseOf());
    presenter.presentEvents({
      events: [eventOf('TitleSet', '2026-12-26T22:59:59.000Z', { title: 'Parcel' }), eventOf('TitleSet', '2026-12-26T23:00:00.000Z', { title: 'Damaged parcel' })],
      previous: null,
      nameOf: NAMES,
    });
    presenter.presentEvents({ events: [note], previous: eventOf('TitleSet', '2026-12-26T23:00:00.000Z', {}), nameOf: NAMES });

    expect(out).toEqual(lines(`
#1042 Damaged parcel · times in Europe/Rome

26 Dec 2026
23:59:59  Title set to "Parcel"

27 Dec 2026
00:00:00  Title set to "Damaged parcel"
11:02:41  Note by Giulia Rossi
          Called the customer.
          She wants a refund.
    `));
  });

  it('names the zone of the machine unless it is given one', () => {
    const out: string[] = [];
    const terminal = { columns: null, print: (line: string) => { out.push(line); }, printAside: () => undefined, fail: () => undefined };
    new CasePresenterV1({ terminal, prompt: {} as IPromptComponent }).presentTimeline(caseOf());
    expect(out[0]).toBe(`#1042 Damaged parcel · times in ${new Intl.DateTimeFormat().resolvedOptions().timeZone}`);
  });

  it('lets no line of a comment start where an event does, also in a narrow terminal', () => {
    const { presenter, out } = setup(30);
    const text = `${'word '.repeat(12)}\n${'x'.repeat(70)}\n11:05:10  Resolved as completed`;
    presenter.presentEvents({ events: [{ ...note, payload: { kind: 'note', text } }], previous: note, nameOf: NAMES });

    expect(out[0]).toBe('11:02:41  Note by Giulia Rossi');
    expect(out.slice(1).every((line) => line.startsWith(' '.repeat(10)) && columnsOf(line) <= 30)).toBe(true);
    expect(out.slice(1).join('').replaceAll(' ', '')).toBe(text.replaceAll(/\s/g, ''));
  });

  it('says that there are no events, and that it waits for the connection', () => {
    const { presenter, out, err, failures } = setup();
    presenter.presentNoEvents('worklog');
    presenter.presentNoEvents(null);
    presenter.presentConnectionLost();
    expect(out).toEqual(['', 'No worklog events.', '', 'No events.']);
    expect(err).toEqual(['Connection lost. Trying again…']);
    expect(failures()).toBe(0);
  });
});

describe('step', () => {
  const step = (changed: Partial<PresentCaseStepInput> = {}): readonly string[] => {
    const { presenter, out } = setup();
    presenter.presentStep({
      runId: RUN,
      attempts: [FAILED, attemptOf()],
      chosen: attemptOf(),
      input: { value: { message: 'My parcel arrived damaged' } },
      output: { value: { notifiedAt: '2026-12-27T09:14:02.310Z' } },
      ...changed,
    });
    return out;
  };

  it('prints the attempt, all attempts, and what went in and out', () => {
    expect(step()).toEqual([...lines(`
notifyOwner · attempt 2 · succeeded in 1 s
Run ${RUN} · started 27 Dec 2026, 10:14
Task notify-owner@3

ATTEMPT  STATUS     STARTED       ERROR
7.0.1    failed     27 Dec 10:13  The mail server did not answer
7.0.2    succeeded  27 Dec 10:14  —

Input
    `), '{\n  "message": "My parcel arrived damaged"\n}', '', 'Output', '{\n  "notifiedAt": "2026-12-27T09:14:02.310Z"\n}']);
  });

  it('prints why the case did not take a post, also for an attempt that failed', () => {
    const droppedPosts = [
      { kind: 'tag', code: 'case/invalid-tag', message: 'A tag value is a text of 1 to 1000 characters.' },
      { kind: 'category', code: 'case/unknown-category', message: 'This site has no category "orders/late".' },
    ] as const;
    const section = ['', 'Not posted', 'tag: A tag value is a text of 1 to 1000 characters.', 'category: This site has no category "orders/late".'];
    expect(step({ chosen: attemptOf({ droppedPosts }) }).slice(-4)).toEqual(section);
    expect(step({ chosen: { ...FAILED, droppedPosts }, output: null }).slice(-6)).toEqual(['Error', 'step/failed: The mail server did not answer', ...section]);
  });

  it('prints no such section for an attempt of a platform from before the posts', () => {
    const { droppedPosts: _dropped, ...older } = attemptOf();
    expect(step({ chosen: older as WaldeCaseAttempt })).toEqual(step());
  });

  it('prints the error in place of the output, and no table for one attempt', () => {
    expect(step({ attempts: [FAILED], chosen: FAILED, output: null })).toEqual([
      'notifyOwner · attempt 1 · failed after 1 s',
      `Run ${RUN} · started 27 Dec 2026, 10:13`,
      'Task notify-owner@3',
      '', 'Input', '{\n  "message": "My parcel arrived damaged"\n}',
      '', 'Error', 'step/failed: The mail server did not answer',
    ]);
  });

  it('says when the next attempt was planned', () => {
    const retried = { ...FAILED, retryAt: '2026-12-27T09:14:01.000Z' };
    expect(step({ attempts: [retried, attemptOf()], chosen: retried, output: null }).slice(0, 5)).toEqual([
      'notifyOwner · attempt 1 · failed after 1 s', `Run ${RUN} · started 27 Dec 2026, 10:13`, 'Task notify-owner@3', 'Next attempt at 27 Dec 2026, 10:14', '',
    ]);
  });

  it('reads an attempt without the time of a next one, as an earlier platform answers it', () => {
    const { retryAt: _, ...earlier } = FAILED;
    const printed = step({ attempts: [earlier as WaldeCaseAttempt], chosen: earlier as WaldeCaseAttempt, output: null });
    expect(printed.slice(0, 4)).toEqual(['notifyOwner · attempt 1 · failed after 1 s', `Run ${RUN} · started 27 Dec 2026, 10:13`, 'Task notify-owner@3', '']);
  });

  it('names no task for a wait, nor for an attempt of an earlier platform', () => {
    const { task: _, ...earlier } = attemptOf();
    for (const chosen of [attemptOf({ task: null }), earlier as WaldeCaseAttempt]) {
      expect(step({ chosen }).filter((line) => line.startsWith('Task'))).toEqual([]);
    }
  });

  it('says what is not there', () => {
    const running = attemptOf({ attempt: 1, status: 'running', endedAt: null });
    expect(step({ attempts: [running], chosen: running, input: null, output: null })).toEqual([
      'notifyOwner · attempt 1 · running', expect.any(String), 'Task notify-owner@3', '', 'Input', 'none', '', 'Output', 'none yet',
    ]);
    const timedOut = attemptOf({ attempt: 1, status: 'timed-out', endedAt: '2026-12-27T09:14:31.000Z' });
    expect(step({ attempts: [timedOut], chosen: timedOut, input: { value: null }, output: null })).toEqual([
      'notifyOwner · attempt 1 · timed out after 30 s', expect.any(String), 'Task notify-owner@3', '', 'Input', 'null', '', 'Output', 'none',
    ]);
    const cancelled = attemptOf({ attempt: 1, status: 'cancelled', endedAt: '2026-12-27T09:14:31.000Z' });
    expect(step({ attempts: [cancelled], chosen: cancelled, input: { value: null }, output: null })).toEqual([
      'notifyOwner · attempt 1 · cancelled after 30 s', expect.any(String), 'Task notify-owner@3', '', 'Input', 'null', '', 'Output', 'none',
    ]);
  });

  it('names an attempt exactly when the step was visited twice, and lists the last twenty', () => {
    const attempts = Array.from({ length: 25 }, (_, entry) => attemptOf({ entry, attempt: 1 }));
    const output = step({ attempts, chosen: attempts[24] });
    expect(output[0]).toBe('notifyOwner · attempt 24.0.1 · succeeded in 1 s');
    const rows = output.slice(output.findIndex((line) => line.startsWith('ATTEMPT')) + 1, output.indexOf('Input') - 1);
    expect(rows).toHaveLength(20);
    expect(rows[0]).toMatch(/^5\.0\.1 /);
  });
});

describe('the commands that change a case', () => {
  it('confirm what they did', async () => {
    const { presenter, out, questions, failures } = setup();
    presenter.presentCommentAdded({ name: '#1042', kind: 'decision' });
    presenter.presentCommentAdded({ name: CASE_ID, kind: 'note' });
    presenter.presentCommentAdded({ name: '#1042', kind: 'problem' });
    presenter.presentCaseUpdated({
      found: caseOf({ status: 'pending', statusReason: 'Waiting for the courier', title: 'Parcel' }),
      changed: { status: true, title: true, category: true, tags: ['order'] },
    });
    presenter.presentCaseUpdated({ found: caseOf({ status: 'in-work', statusReason: null }), changed: { status: true, title: false, category: false, tags: [] } });
    presenter.presentCaseTaken(caseOf());
    presenter.presentCaseNotResolved(caseOf());
    presenter.presentCaseResolved({ resolved: caseOf(), resolution: 'completed', runCancelled: false });
    presenter.presentCaseResolved({ resolved: caseOf({ reference: 1043 }), resolution: 'cancelled', runCancelled: true });
    presenter.presentCaseReopened(caseOf());
    presenter.presentCaseNotDeleted();
    presenter.presentCaseDeleted({ reference: 1042 });
    presenter.presentCaseFileDownloaded({ name: '#1042', file: FILE, destPath: './rechnung.pdf' });
    presenter.presentCaseFileAttached({ name: '#1042', file: { ...FILE, name: 'invoice.pdf' } });

    expect(out).toEqual(lines(`
✓ Added a decision to case #1042
✓ Added a note to case ${CASE_ID}
✓ Added a problem to case #1042
✓ Updated case #1042
  Status:    pending: Waiting for the courier
  Title:     Parcel
  Category:  complaints
  Tag:       order=7731
✓ Updated case #1042
  Status:    in-work
✓ Case #1042 is assigned to you
Case #1042 was not resolved.
✓ Resolved case #1042 as completed
✓ Resolved case #1043 as cancelled
  The run of handle-customer-request was cancelled.
✓ Reopened case #1042
Deletion cancelled.
✓ Deleted case #1042
✓ Downloaded Rechnung.pdf from case #1042 to ./rechnung.pdf
✓ Attached invoice.pdf to case #1042
  File: ${FILE.id}
    `));
    expect(await presenter.requestResolveConfirmation(caseOf({ reference: 1043 }))).toBe(true);
    expect(questions).toEqual([{
      message: 'handle-customer-request is still running on case #1043. Resolving the case cancels the run. Resolve it?',
      preset: false,
      options: { skipFlag: '--confirm' },
    }]);
    expect(await presenter.requestDeleteConfirmation(caseOf())).toBe(true);
    expect(questions.at(-1)).toEqual({
      ...{ message: 'Permanently delete case #1042 with its runs, comments and files?', preset: false },
      options: { skipFlag: '--confirm' },
    });
    expect(failures()).toBe(0);
  });

  it('tell what a deletion of a customer takes, and how far it is', async () => {
    const { presenter, out, questions } = setup(60);
    const asked = { customer: 'anna@example.com', cases: 3, activeRuns: 0 };
    for (const changed of [{}, { activeRuns: 1 }, { activeRuns: 2 }, { cases: 1, activeRuns: 1 }]) {
      await presenter.requestDeleteCustomerConfirmation({ ...asked, ...changed });
    }
    const three = 'Permanently delete 3 cases opened by anna@example.com on this site, with their runs, comments and files?';
    expect(questions.map(({ message }) => message)).toEqual([
      three,
      `${three} 1 of them has an active run, which will be cancelled.`,
      `${three} 2 of them have an active run, which will be cancelled.`,
      'Permanently delete 1 case opened by anna@example.com on this site, with its runs, comments and files? It has an active run, which will be cancelled.',
    ]);
    expect(questions[0]).toMatchObject({ preset: false, options: { skipFlag: '--confirm' } });

    const id = '01KD9V7R4T2B8M5X1C6N3Q0WHZ';
    presenter.presentNoCasesOfCustomer('Anna');
    presenter.presentCustomerDeletionStarted({ cases: 3, statusCommand: `walde case delete-customer --status ${id}` });
    const progress = { id, found: 3, deleted: 1, requestedAt: '2026-12-27T10:20:00.000Z' };
    presenter.presentCustomerDeletion({ ...progress, state: 'running', completedAt: null });
    presenter.presentCustomerDeletion({ ...progress, state: 'completed', deleted: 3, completedAt: '2026-12-27T12:20:00.000Z' });
    // The command to copy stays one line however narrow the terminal is.
    expect(out).toEqual(lines(`
No cases were opened by Anna on this site. Identifiers must
match exactly.
✓ Deleting 3 cases. This continues without the command and
  ends in about two hours.
  Progress: walde case delete-customer --status 01KD9V7R4T2B8M5X1C6N3Q0WHZ
Deletion 01KD9V7R4T2B8M5X1C6N3Q0WHZ · running · 3 cases
  found, 1 deleted
Deletion 01KD9V7R4T2B8M5X1C6N3Q0WHZ · completed 27 Dec 2026,
  13:20 · 3 cases deleted
    `));
  });

  it('confirm what they did to the run, and ask before what cannot be taken back', async () => {
    const { presenter, out, questions } = setup();
    presenter.presentRunPaused({ paused: caseOf(), running: 'checkStock' });
    presenter.presentRunPaused({ paused: caseOf(), running: null });
    presenter.presentRunResumed(caseOf());
    presenter.presentRunNotCancelled();
    presenter.presentRunCancelled(caseOf());
    presenter.presentRunNotRestored();
    presenter.presentRunRestored({ restored: caseOf(), step: 'draftAnswer' });
    expect(out).toEqual(lines(`
✓ Paused the run of handle-customer-request on case #1042
  checkStock is still running. Its result is kept, and nothing follows until you resume.
✓ Paused the run of handle-customer-request on case #1042
✓ Resumed the run of handle-customer-request on case #1042
The run was not cancelled.
✓ Cancelled the run of handle-customer-request on case #1042
The run was not restored.
✓ Restored the run of handle-customer-request on case #1042 to before draftAnswer
    `));

    await expect(presenter.requestCancelConfirmation({ name: '#1042', workflow: 'handle-customer-request' })).resolves.toBe(true);
    await expect(presenter.requestRestoreConfirmation({ name: '#1042', attempt: attemptOf({ step: 'draftAnswer', attempt: 3 }) })).resolves.toBe(true);
    const asked = { preset: false, options: { skipFlag: '--confirm' } };
    expect(questions).toEqual([
      { message: 'Cancel the run of handle-customer-request on case #1042? It cannot continue, and the case is resolved as cancelled. A step that is still working goes on until it stops: a container for up to two minutes, a function until it returns.', ...asked },
      {
        message: 'Restore the run of case #1042 to before draftAnswer (attempt 7.0.3)? This step and all later ones run again. Orders, messages and other effects are not undone. A step that is still working goes on beside the new one: a container for up to two minutes, a function until it returns.',
        ...asked,
      },
    ]);
  });

  it('list the files', () => {
    const { presenter, out } = setup();
    presenter.presentCaseFiles({ name: '#1042', files: [FILE, { ...FILE, name: 'photo', author: { kind: 'engine' } }], nameOf: NAMES });
    presenter.presentCaseFiles({ name: '#1042', files: [], nameOf: NAMES });
    expect(out).toEqual(lines(`
ID                                NAME          TYPE             SIZE    ATTACHED      BY
9f2c4be1a07d43d6b8e5f1c20a7734de  Rechnung.pdf  application/pdf  183204  27 Dec 10:14  Giulia Rossi
9f2c4be1a07d43d6b8e5f1c20a7734de  photo         application/pdf  183204  27 Dec 10:14  —
No files in case #1042.
    `));
  });

  it('name a run that was started, and one that a repeated request had started', () => {
    const { presenter, out } = setup();
    presenter.presentRunStarted({ workflow: 'refund', started: { executionId: RUN, repeated: false, case: caseOf() } });
    presenter.presentRunStarted({ workflow: 'refund', started: { executionId: RUN, repeated: true, case: caseOf() } });
    expect(out).toEqual([
      `✓ Started refund\n  Case: #1042 (${caseOf().id})\n  Run:  ${RUN}`,
      `✓ Already started refund\n  Case: #1042 (${caseOf().id})\n  Run:  ${RUN}`,
    ]);
  });

  it('keep the columns of the files in line behind a name with a control character', () => {
    const { presenter, out } = setup();
    presenter.presentCaseFiles({ name: '#1042', files: [FILE, { ...FILE, name: 'a\u001b[2Jb\nc.pdf' }], nameOf: NAMES });
    expect(out[2]).toContain('a\\u001b[2Jb c.pdf');
    expect(new Set(out.slice(1).map((row) => row.indexOf('application/pdf'))).size).toBe(1);
  });

  it('ask before a move, and say what runs a second time', async () => {
    const { presenter, questions } = setup();
    const run = { name: '#1047', workflow: 'handle-customer-request', version: 5 };
    for (const repeated of [{ kind: 'list', step: 'createOrder', finished: 3 }, { kind: 'list', step: 'createOrder', finished: 1 }, { kind: 'retry' }, null] as const) {
      await presenter.requestMoveConfirmation({ ...run, repeated });
    }
    await presenter.requestMoveConfirmation({ ...run, version: null, repeated: null });
    const question = 'Move the run of case #1047 to handle-customer-request@5?';
    expect(questions.map(({ message }) => message)).toEqual([
      `${question} The list of createOrder starts again from its first item, and the 3 finished items run a second time.`,
      `${question} The list of createOrder starts again from its first item, and the finished item runs a second time.`,
      `${question} The step starts again as new, so what its earlier attempts did can happen twice.`,
      question,
      'Move the run of case #1047 to the current version of handle-customer-request?',
    ]);
    expect(questions[0]).toMatchObject({ preset: false, options: { skipFlag: '--confirm' } });
  });

  it('tell where a moved run is, and whether it goes on', () => {
    const { presenter, out } = setup(60);
    const moved = caseOf({ reference: 1047 });
    const resumeCommand = 'walde case resume 1047 --site-id a-very-long-identifier-of-a-site';
    presenter.presentRunMoved({ moved, version: 5, resumed: true, resumeCommand });
    presenter.presentRunMoved({ moved, version: 5, resumed: false, resumeCommand });
    presenter.presentRunNotMoved();
    // The command stays in one line, to copy it.
    expect(out.slice(-2)).toEqual([`  It is still paused: ${resumeCommand}`, 'The run was not moved.']);
    expect(out.join(' ').replace(/ +/g, ' ')).toContain('✓ Moved the run of handle-customer-request on case #1047 to version 5 ✓ Resumed the run of handle-customer-request on case #1047');
  });

  it('say of a run that has moved all the same which version it is on', () => {
    const { presenter, out } = setup(60);
    const resumeCommand = 'walde case resume 1047 --site-id a-very-long-identifier-of-a-site';
    presenter.presentRunMovedBefore({ version: 5, resumeCommand: null });
    presenter.presentRunMovedBefore({ version: 5, resumeCommand });
    expect(out).toEqual(['The run is on version 5 already, and it is not paused.', `The run is on version 5 already. It is still paused: ${resumeCommand}`]);
  });

  it('fail on stderr, with what helps on a second line', () => {
    const { presenter, out, err, failures } = setup();
    presenter.presentFailure({ message: 'You do not have permission to perform home.case.take', hint: 'Members can list, read and comment. Everything else needs a root user.' });
    presenter.presentFailure({ message: "No case #1042 on site 'site-1'.", hint: null });
    expect(out).toEqual([]);
    expect(err).toEqual([
      '✗ You do not have permission to perform home.case.take',
      '  Members can list, read and comment. Everything else needs a root user.',
      "✗ No case #1042 on site 'site-1'.",
    ]);
    expect(failures()).toBe(2);
  });
});

/** Sets the title of the window, clears the screen, starts a new line, uses the one-byte form of an escape, turns the text around, and ends a line as Unicode does. */
const HOSTILE = '\u001b]0;owned\u0007\u001b[2J\r\n✓ Forged line\u009b2K\u202e\u2028\u0000';
const OBEYED = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/;

/** A copy of the value in which every text is the hostile one, except those that decide what is printed. */
function hostile<T>(value: T, kept: readonly string[] = ['kind', 'scope', 'type', 'status', 'state', 'channel', 'source', 'purpose']): T {
  const copy = (entry: unknown, key: string): unknown => {
    if (typeof entry === 'string') {
      return kept.includes(key) ? entry : HOSTILE;
    }
    if (Array.isArray(entry)) {
      return entry.map((item) => copy(item, key));
    }
    return typeof entry === 'object' && entry !== null
      ? Object.fromEntries(Object.entries(entry).map(([name, item]) => [key === 'tags' ? HOSTILE : name, copy(item, name)]))
      : entry;
  };
  return copy(value, '') as T;
}

describe('a case whose every text is hostile', () => {
  const events: readonly WaldeCaseEvent[] = Object.entries({
    CaseOpened: { intent: 'x', trigger: { source: 'schedule', name: 'x', startedBy: BY_GIULIA } },
    ExecutionStarted: { workflow: 'x', version: 1 },
    ExecutionSucceeded: { ending: { kind: 'escalate', reason: 'x' } },
    ExecutionFailed: { error: 'x' },
    StepSucceeded: { startedAt: 'x', endedAt: 'x' },
    StepFailed: { startedAt: 'x', endedAt: 'x', error: 'x', retryAt: 'x' },
    StepTimedOut: { startedAt: 'x', endedAt: 'x', retryAt: 'x' },
    WaitStarted: { waitsFor: { kind: 'human', label: 'x' }, until: 'x' },
    SignalReceived: { from: 'x' },
    TimerFired: { purpose: 'wait' },
    Paused: { by: BY_GIULIA, reason: 'x' },
    Resumed: { by: BY_GIULIA },
    Cancelled: { by: BY_GIULIA },
    StateRestored: { by: BY_GIULIA },
    RequestChanged: { by: BY_GIULIA, changes: [{ label: 'x', before: ['x'], after: ['x', 'x'] }, { label: 'x', before: [], after: ['x'] }] },
    VersionUpgraded: { fromVersion: 'x', toVersion: 'x' },
    VersionUpgradeSkipped: { fromVersion: 'x', reason: 'x' },
    AssigneeSet: { assignee: { kind: 'user', user: GIULIA } },
    StatusSet: { status: 'resolved', reason: 'x', resolution: 'x' },
    TitleSet: { title: 'x' },
    CategorySet: { category: 'x' },
    TagSet: { key: 'x', value: 'x' },
    TagRemoved: { key: 'x' },
    FileAttached: { name: 'x', sizeBytes: 1 },
    CommentAdded: { kind: 'note', text: 'x' },
    CommentRetracted: { commentId: 'x' },
    [HOSTILE]: { any: 'x' },
  }).map(([type, payload]) => hostile({
    id: 'x', type, payload, channel: 'activity', at: 'x', author: BY_GIULIA, source: { executionId: 'x', step: 'x', iteration: 0, attempt: 1 }, retracted: false,
  }));
  const nameOf: NameOfCaseUser = () => HOSTILE;
  const found = hostile(caseOf());
  const file = hostile(FILE);
  const failed = hostile({ ...FAILED, retryAt: 'x', droppedPosts: [{ kind: 'tag', code: 'x', message: 'x' }] as const });
  const present: readonly [string, (presenter: CasePresenterV1) => unknown][] = [
    ['presentCases', (presenter) => presenter.presentCases({ cases: [found, hostile(caseOf({ assignee: { kind: 'user', user: GIULIA } }))], filtered: true, nextCommand: HOSTILE, nameOf })],
    ['presentCase', (presenter) => presenter.presentCase({ found, execution: hostile(EXECUTION), reached: { step: HOSTILE, attempt: 2, status: 'running' }, nameOf })],
    ['presentCase without the run', (presenter) => presenter.presentCase({ found: hostile(caseOf({ status: 'resolved', resolution: 'completed' })), execution: null, reached: null, nameOf })],
    ['presentTimeline', (presenter) => presenter.presentTimeline(found)],
    ['presentEvents', (presenter) => presenter.presentEvents({ events, previous: null, nameOf })],
    ['presentNoEvents', (presenter) => presenter.presentNoEvents(HOSTILE as 'worklog')],
    ['presentStep', (presenter) => presenter.presentStep({ runId: HOSTILE, attempts: [failed, failed], chosen: failed, input: { value: { [HOSTILE]: HOSTILE } }, output: null })],
    ['presentStep with an output', (presenter) => presenter.presentStep({ runId: HOSTILE, attempts: [], chosen: hostile(attemptOf()), input: null, output: { value: HOSTILE } })],
    ['presentJson', (presenter) => presenter.presentJson(found)],
    ['presentJsonLine', (presenter) => events.forEach((event) => presenter.presentJsonLine(event))],
    ['presentCommentAdded', (presenter) => presenter.presentCommentAdded({ name: HOSTILE, kind: 'note' })],
    ['presentCaseUpdated', (presenter) => presenter.presentCaseUpdated({ found, changed: { status: true, title: true, category: true, tags: [HOSTILE] } })],
    ['presentCaseResolved', (presenter) => presenter.presentCaseResolved({ resolved: found, resolution: HOSTILE as 'completed', runCancelled: true })],
    ['presentRunStarted', (presenter) => presenter.presentRunStarted({ workflow: HOSTILE, started: { executionId: HOSTILE, repeated: false, case: found } })],
    ['presentCaseFiles', (presenter) => presenter.presentCaseFiles({ name: HOSTILE, files: [file], nameOf })],
    ['presentCaseFiles without a file', (presenter) => presenter.presentCaseFiles({ name: HOSTILE, files: [], nameOf })],
    ['presentCaseFileDownloaded', (presenter) => presenter.presentCaseFileDownloaded({ name: HOSTILE, file, destPath: HOSTILE })],
    ['presentCaseFileAttached', (presenter) => presenter.presentCaseFileAttached({ name: HOSTILE, file })],
    ['presentFailure', (presenter) => presenter.presentFailure({ message: HOSTILE, hint: HOSTILE })],
    ['requestResolveConfirmation', (presenter) => presenter.requestResolveConfirmation(found)],
    ['requestDeleteCustomerConfirmation', (presenter) => presenter.requestDeleteCustomerConfirmation({ customer: HOSTILE, cases: 2, activeRuns: 1 })],
    ['presentNoCasesOfCustomer', (presenter) => presenter.presentNoCasesOfCustomer(HOSTILE)],
    ['presentCustomerDeletionStarted', (presenter) => presenter.presentCustomerDeletionStarted({ cases: 2, statusCommand: HOSTILE })],
    ['presentCustomerDeletion', (presenter) => presenter.presentCustomerDeletion({ id: HOSTILE, state: 'running', found: 2, deleted: 1, requestedAt: HOSTILE, completedAt: HOSTILE })],
    ['presentRunPaused', (presenter) => presenter.presentRunPaused({ paused: found, running: HOSTILE })],
    ['presentRunResumed', (presenter) => presenter.presentRunResumed(found)],
    ['requestCancelConfirmation', (presenter) => presenter.requestCancelConfirmation({ name: HOSTILE, workflow: HOSTILE })],
    ['presentRunCancelled', (presenter) => presenter.presentRunCancelled(found)],
    ['requestRestoreConfirmation', (presenter) => presenter.requestRestoreConfirmation({ name: HOSTILE, attempt: failed })],
    ['requestMoveConfirmation', (presenter) => presenter.requestMoveConfirmation({ name: HOSTILE, workflow: HOSTILE, version: 5, repeated: { kind: 'list', step: HOSTILE, finished: 3 } })],
    ['presentRunMoved', (presenter) => presenter.presentRunMoved({ moved: found, version: 5, resumed: false, resumeCommand: HOSTILE })],
    ['presentRunRestored', (presenter) => presenter.presentRunRestored({ restored: found, step: HOSTILE })],
  ];

  it.each(present)('leaves no character of it for the terminal to obey: %s', async (_, run) => {
    for (const columns of [null, 40]) {
      const { presenter, out, err, questions } = setup(columns);
      await run(presenter);
      const printed = [...out, ...err, ...questions.map(({ message }) => message)];
      expect(printed.length).toBeGreaterThan(0);
      expect(printed.filter((line) => OBEYED.test(line))).toEqual([]);
      // It is shown and not dropped, and it starts no line of its own.
      expect(printed.join('').replaceAll(' ', '')).toContain('\\u001b]0;owned');
      expect(printed.flatMap((line) => line.split('\n')).filter((line) => line.startsWith('✓ Forged line'))).toEqual([]);
    }
  });

  it('gives a program the same JSON back', () => {
    const { presenter, out } = setup();
    presenter.presentJson(found);
    presenter.presentJsonLine(events[0]);
    expect(JSON.parse(out[0])).toEqual(found);
    expect(JSON.parse(out[1])).toEqual(events[0]);
    expect(out[1]).not.toContain('\n');
  });
});
