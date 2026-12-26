import { describe, expect, it } from 'vitest';
import type { CaseAuthor, WaldeCaseEvent } from '@walde.ai/sdk';

import { describeCaseEvent, type CaseEventDescription } from '../describe-case-event';

const GIULIA = { scope: 'walde', userId: 'u-giulia' } as const;
const ANNA = { scope: 'pool', pool: 'customers', userId: 'u-anna' } as const;
const ENGINE: CaseAuthor = { kind: 'engine' };
const BY_GIULIA: CaseAuthor = { kind: 'user', user: GIULIA, name: 'Giulia Rossi' };
const BY_STEP: CaseAuthor = { kind: 'step', execution: 'run', step: 'classify', attempt: 1 };
const BY_AGENT: CaseAuthor = { kind: 'agent', agent: 'support', runId: 'r', execution: 'run', step: 'answer', entry: 1, iteration: 0, attempt: 1 };
const BY_API: CaseAuthor = { kind: 'cloud-api', task: 'uploads', onBehalfOf: null };
const FOR_ANNA: CaseAuthor = { kind: 'cloud-api', task: 'uploads', onBehalfOf: ANNA };

const START = '2026-12-27T09:14:00.000Z';
const END = '2026-12-27T09:14:01.000Z';

function described(type: string, payload: Record<string, unknown>, changed: Partial<WaldeCaseEvent> = {}): CaseEventDescription {
  const event: WaldeCaseEvent = { id: 'e', type, channel: 'activity', at: END, author: ENGINE, payload, source: null, retracted: false, ...changed };
  return describeCaseEvent(event, {
    nameOf: (user) => (user.scope === 'pool' ? `${user.pool}:${user.userId}` : user.userId === GIULIA.userId ? 'Giulia Rossi' : user.userId),
    timeZone: 'Europe/Rome',
  });
}

const at = (step: string, attempt: number): Pick<WaldeCaseEvent, 'source'> => ({ source: { executionId: 'run', step, iteration: 0, attempt } });
const opened = (source: string, startedBy: CaseAuthor, name?: string | null): Record<string, unknown> => ({ intent: 'My parcel arrived damaged', trigger: { source, name, startedBy } });

describe('describeCaseEvent', () => {
  it.each<[string, Record<string, unknown>, Partial<WaldeCaseEvent>, string]>([
    ['CaseOpened', opened('api', BY_GIULIA), {}, 'Opened through the API by Giulia Rossi: My parcel arrived damaged'],
    ['CaseOpened', opened('api', BY_API), {}, 'Opened through the API by uploads: My parcel arrived damaged'],
    ['CaseOpened', opened('api', ENGINE), {}, 'Opened through the API: My parcel arrived damaged'],
    ['CaseOpened', opened('schedule', ENGINE), {}, 'Opened by a schedule: My parcel arrived damaged'],
    ['CaseOpened', opened('schedule', ENGINE, null), {}, 'Opened by a schedule: My parcel arrived damaged'],
    ['CaseOpened', opened('schedule', ENGINE, 'nightly'), {}, 'Opened by the schedule "nightly": My parcel arrived damaged'],
    ['CaseOpened', opened('event', ENGINE), {}, 'Opened by an event trigger: My parcel arrived damaged'],
    ['CaseOpened', opened('event', ENGINE, 'order.paid'), {}, 'Opened by the event trigger "order.paid": My parcel arrived damaged'],
    ['CaseOpened', opened('whatsapp', ENGINE), {}, 'Opened by a WhatsApp message: My parcel arrived damaged'],
    ['CaseOpened', opened('conversation', BY_GIULIA, 'claim-by-chat'), {}, 'Opened in a conversation with Walde by Giulia Rossi: My parcel arrived damaged'],
    ['CaseOpened', opened('mail', ENGINE), {}, 'Opened: My parcel arrived damaged'],
    ['ExecutionStarted', { workflow: 'handle-customer-request', version: 4 }, {}, 'Run started: handle-customer-request version 4'],
    ['ExecutionSucceeded', { ending: { kind: 'end' } }, {}, 'Run succeeded'],
    ['ExecutionSucceeded', { ending: { kind: 'escalate', reason: 'The owner must take over' } }, {}, 'Run ended and escalated the case: The owner must take over'],
    ['ExecutionFailed', { error: 'No route matched' }, {}, 'Run failed: No route matched'],
    ['StepSucceeded', { startedAt: START, endedAt: '2026-12-27T09:14:02.000Z' }, at('classify', 1), 'classify succeeded in 2 s'],
    ['StepSucceeded', { startedAt: START, endedAt: END }, at('notifyOwner', 2), 'notifyOwner succeeded on attempt 2 in 1 s'],
    ['StepFailed', { startedAt: START, endedAt: END, error: 'The mail server did not answer' }, at('notifyOwner', 1), 'notifyOwner failed on attempt 1 after 1 s: The mail server did not answer'],
    ['StepFailed', { startedAt: null, endedAt: END, error: 'Not started' }, at('notifyOwner', 1), 'notifyOwner failed on attempt 1: Not started'],
    ['StepFailed', { startedAt: START, endedAt: END, error: 'No answer', retryAt: '2026-12-27T09:14:02.000Z' }, at('notifyOwner', 1), 'notifyOwner failed on attempt 1 after 1 s: No answer, next attempt at 10:14:02'],
    ['StepFailed', { startedAt: START, endedAt: END, error: 'No answer', retryAt: null }, at('notifyOwner', 3), 'notifyOwner failed on attempt 3 after 1 s: No answer'],
    ['StepTimedOut', { startedAt: START, endedAt: '2026-12-27T09:15:04.000Z', error: 'x' }, at('notifyOwner', 3), 'notifyOwner timed out on attempt 3 after 1 min 4 s'],
    ['StepTimedOut', { startedAt: START, endedAt: END, retryAt: '2026-12-27T23:30:00.000Z' }, at('notifyOwner', 1), 'notifyOwner timed out on attempt 1 after 1 s, next attempt at 28 Dec 2026, 00:30'],
    ['WaitStarted', { waitsFor: { kind: 'timer', label: 'coolDown' }, until: '2026-12-28T09:00:00.000Z' }, at('coolDown', 1), 'coolDown waits until 28 Dec 2026, 10:00'],
    ['WaitStarted', { waitsFor: { kind: 'callback', label: 'askMill' }, until: '2026-12-28T09:00:00.000Z' }, at('askMill', 1), 'askMill waits for an answer until 28 Dec 2026, 10:00'],
    ['WaitStarted', { waitsFor: { kind: 'callback', label: 'askMill' }, until: null }, at('askMill', 1), 'askMill waits for an answer'],
    ['WaitStarted', { waitsFor: { kind: 'human', label: 'the approval' }, until: '2026-12-28T09:00:00.000Z' }, at('askOwner', 1), 'askOwner waits for the approval until 28 Dec 2026, 10:00'],
    ['WaitStarted', { waitsFor: { kind: 'parcel', label: 'the courier' }, until: null }, at('pickup', 1), 'pickup waits for the courier'],
    ['SignalReceived', { from: 'Molino Rossi' }, {}, 'Answer received from Molino Rossi'],
    ['TimerFired', { purpose: 'wait' }, {}, 'The wait is over'],
    ['TimerFired', { purpose: 'timeout' }, {}, 'The time limit was reached'],
    ['Paused', { by: BY_GIULIA, reason: 'Wrong price' }, { author: BY_GIULIA }, 'Run paused by Giulia Rossi: Wrong price'],
    ['Paused', { by: ENGINE, reason: 'The version is broken' }, {}, 'Run paused: The version is broken'],
    ['Resumed', { by: BY_GIULIA }, { author: BY_GIULIA }, 'Run resumed by Giulia Rossi'],
    ['Resumed', { by: ENGINE }, {}, 'Run resumed'],
    ['Cancelled', { by: BY_GIULIA }, { author: BY_GIULIA }, 'Run cancelled by Giulia Rossi'],
    ['StateRestored', { by: BY_GIULIA }, { author: BY_GIULIA }, 'Run restored to an earlier state by Giulia Rossi'],
    ['VersionUpgraded', { fromVersion: 4, toVersion: 5 }, {}, 'Run moved from version 4 to 5'],
    ['VersionUpgradeSkipped', { fromVersion: 4, toVersion: 5, reason: 'The step is gone' }, {}, 'Run stays on version 4: The step is gone'],
    ['AssigneeSet', { assignee: { kind: 'execution', executionId: 'run' } }, {}, 'Assigned to the run'],
    ['AssigneeSet', { assignee: { kind: 'nobody' } }, {}, 'Assigned to nobody'],
    ['AssigneeSet', { assignee: { kind: 'user', user: GIULIA } }, { author: BY_GIULIA }, 'Assigned to Giulia Rossi'],
    ['AssigneeSet', { assignee: { kind: 'user', user: ANNA } }, { author: BY_GIULIA }, 'Assigned to customers:u-anna · Giulia Rossi'],
    ['StatusSet', { status: 'pending', reason: 'Waiting for the courier', resolution: null }, { author: BY_GIULIA }, 'Status set to pending: Waiting for the courier · Giulia Rossi'],
    ['StatusSet', { status: 'in-work', reason: null, resolution: null }, { author: BY_STEP }, 'Status set to in-work · step classify'],
    ['StatusSet', { status: 'resolved', reason: 'Refunded by hand', resolution: 'completed' }, { author: BY_GIULIA }, 'Resolved as completed: Refunded by hand · Giulia Rossi'],
    ['StatusSet', { status: 'resolved', reason: null, resolution: 'duplicate' }, { author: BY_AGENT }, 'Resolved as duplicate · agent support'],
    ['StatusSet', { status: 'open', reason: 'The refund did not arrive', resolution: null }, { author: BY_GIULIA }, 'Reopened: The refund did not arrive · Giulia Rossi'],
    ['TitleSet', { title: 'Damaged parcel' }, { author: BY_STEP }, 'Title set to "Damaged parcel" · step classify'],
    ['CategorySet', { category: 'orders/new' }, {}, 'Category set to orders/new'],
    ['TagSet', { key: 'order', value: '7731' }, { author: BY_API }, 'Tag order set to "7731" · uploads'],
    ['TagRemoved', { key: 'order' }, { author: BY_GIULIA }, 'Tag order removed · Giulia Rossi'],
    ['FileAttached', { name: 'Rechnung.pdf', sizeBytes: 183204 }, { author: FOR_ANNA }, 'File attached: Rechnung.pdf (183204 bytes) · uploads, on behalf of customers:u-anna'],
    ['CommentRetracted', { commentId: 'c' }, { author: BY_GIULIA }, 'Comment retracted · Giulia Rossi'],
    ['CaseMerged', { into: 1043 }, { author: BY_GIULIA }, 'CaseMerged'],
    ['toString', {}, {}, 'toString'],
  ])('%s with %j', (type, payload, changed, line) => {
    expect(described(type, payload, changed)).toEqual({ line, text: null });
  });

  it.each([
    ['note', 'Note by Giulia Rossi'],
    ['decision', 'Decision by Giulia Rossi'],
    ['problem', 'Problem by Giulia Rossi'],
  ])('shows a %s with its text', (kind, line) => {
    expect(described('CommentAdded', { kind, text: 'Called.\nWants a refund.' }, { author: BY_GIULIA })).toEqual({ line, text: 'Called.\nWants a refund.' });
  });

  it('shows no text of a comment that was taken back', () => {
    const retracted = { author: BY_GIULIA, retracted: true };
    expect(described('CommentAdded', { kind: 'note', text: null }, retracted)).toEqual({ line: 'Note by Giulia Rossi, retracted', text: null });
    expect(described('CommentAdded', { kind: 'note', text: 'still here' }, retracted).text).toBeNull();
  });
});
