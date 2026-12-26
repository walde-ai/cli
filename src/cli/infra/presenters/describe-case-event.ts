import type { CaseAssignee, CaseAuthor, CaseUser, WaldeCaseEvent } from '@walde.ai/sdk';

import type { CaseEventPayloads } from '@/cli/domain/entities/case/case-event-payloads';
import type { NameOfCaseUser } from '@/cli/domain/ports/presenters/i-case-presenter';
import { formatClockTime, formatDay, formatDuration, formatFullTime } from '@/cli/domain/utils/terminal-time';

/** An event as the timeline shows it. Both texts hold what strangers wrote as they wrote it, so they are not safe to print yet. */
export interface CaseEventDescription {
  readonly line: string;
  /** What stands below the line: the text of a comment, or the values of a changed request. */
  readonly text: string | null;
}

export interface DescribeCaseEventOptions {
  readonly nameOf: NameOfCaseUser;
  /** The zone of the times; the machine's own by default. */
  readonly timeZone?: string;
}

interface EventScene extends DescribeCaseEventOptions {
  readonly event: WaldeCaseEvent;
}

type CaseEventType = keyof CaseEventPayloads;

const COMMENT_HEADINGS = { note: 'Note', decision: 'Decision', problem: 'Problem' } as const;

const LINES: { readonly [T in CaseEventType]: (payload: CaseEventPayloads[T], scene: EventScene) => string } = {
  CaseOpened: ({ intent, trigger }, { nameOf }) => `${openedBy(trigger, nameOf)}: ${intent}`,
  ExecutionStarted: ({ workflow, version }) => `Run started: ${workflow} version ${version}`,
  ExecutionSucceeded: ({ ending }) => (ending.kind === 'end' ? 'Run succeeded' : `Run ended and escalated the case: ${ending.reason}`),
  ExecutionFailed: ({ error }) => `Run failed: ${error}`,
  StepSucceeded: ({ startedAt, endedAt }, { event }) => {
    const attempt = event.source?.attempt ?? 1;
    return `${stepOf(event)} succeeded${attempt > 1 ? ` on attempt ${attempt}` : ''}${lasting('in', startedAt, endedAt)}`;
  },
  StepFailed: ({ startedAt, endedAt, error, retryAt }, { event, timeZone }) =>
    `${stepOf(event)} failed on attempt ${attemptOf(event)}${lasting('after', startedAt, endedAt)}: ${error}${nextAttempt(retryAt, event.at, timeZone)}`,
  StepTimedOut: ({ startedAt, endedAt, retryAt }, { event, timeZone }) =>
    `${stepOf(event)} timed out on attempt ${attemptOf(event)}${lasting('after', startedAt, endedAt)}${nextAttempt(retryAt, event.at, timeZone)}`,
  WaitStarted: ({ waitsFor, until }, { event, timeZone }) =>
    `${stepOf(event)} waits${objectOfWait(waitsFor)}${until === null ? '' : ` until ${formatFullTime(until, timeZone)}`}`,
  SignalReceived: ({ from }) => `Answer received from ${from}`,
  TimerFired: ({ purpose }) => (purpose === 'timeout' ? 'The time limit was reached' : 'The wait is over'),
  Paused: ({ by, reason }, { nameOf }) => `Run paused${byAuthor(by, nameOf)}: ${reason}`,
  Resumed: ({ by }, { nameOf }) => `Run resumed${byAuthor(by, nameOf)}`,
  Cancelled: ({ by }, { nameOf }) => `Run cancelled${byAuthor(by, nameOf)}`,
  StateRestored: ({ by }, { nameOf }) => `Run restored to an earlier state${byAuthor(by, nameOf)}`,
  RequestChanged: ({ by }, { nameOf }) => `Request changed${byAuthor(by, nameOf)}`,
  VersionUpgraded: ({ fromVersion, toVersion }) => `Run moved from version ${fromVersion} to ${toVersion}`,
  VersionUpgradeSkipped: ({ fromVersion, reason }) => `Run stays on version ${fromVersion}: ${reason}`,
  AssigneeSet: ({ assignee }, scene) => signed(`Assigned to ${nameOfAssignee(assignee, scene.nameOf)}`, scene, assignee.kind === 'user' ? assignee.user : null),
  StatusSet: (payload, scene) => signed(statusLine(payload), scene),
  TitleSet: ({ title }, scene) => signed(`Title set to "${title}"`, scene),
  CategorySet: ({ category }, scene) => signed(`Category set to ${category}`, scene),
  TagSet: ({ key, value }, scene) => signed(`Tag ${key} set to "${value}"`, scene),
  TagRemoved: ({ key }, scene) => signed(`Tag ${key} removed`, scene),
  FileAttached: ({ name, sizeBytes }, scene) => signed(`File attached: ${name} (${sizeBytes} bytes)`, scene),
  CommentAdded: ({ kind }, { event, nameOf }) => {
    const author = nameOfCaseAuthor(event.author, nameOf);
    return `${COMMENT_HEADINGS[kind]}${author === null ? '' : ` by ${author}`}${event.retracted ? ', retracted' : ''}`;
  },
  CommentRetracted: (_, scene) => signed('Comment retracted', scene),
};

/** The types that have a text below their line. */
const TEXTS: { readonly [T in CaseEventType]?: (payload: CaseEventPayloads[T], event: WaldeCaseEvent) => string | null } = {
  RequestChanged: ({ changes }) => changes.map(changedValue).join('\n'),
  CommentAdded: ({ text }, { retracted }) => (retracted ? null : text),
};

/** A type of a newer platform prints its name, so that this version still shows that something happened. */
export function describeCaseEvent(event: WaldeCaseEvent, options: DescribeCaseEventOptions): CaseEventDescription {
  const { type, payload } = event;
  if (!isKnown(type)) {
    return { line: type, text: null };
  }
  // The table pairs each type with its payload, which the compiler cannot follow through a union.
  const describe = LINES[type] as (payload: WaldeCaseEvent['payload'], scene: EventScene) => string;
  const textOf = TEXTS[type] as ((payload: WaldeCaseEvent['payload'], event: WaldeCaseEvent) => string | null) | undefined;
  return { line: describe(payload, { ...options, event }), text: textOf?.(payload, event) ?? null };
}

/** In the form in which the person read it in the conversation: a list has a line for each entry. */
function changedValue({ label, before, after }: CaseEventPayloads['RequestChanged']['changes'][number]): string {
  return before.length > 1 || after.length > 1 ? `${sideOf(label, after)}\n${sideOf('Before', before)}` : `${sideOf(label, after)} (before: ${before[0] ?? 'none'})`;
}

function sideOf(label: string, lines: readonly string[]): string {
  return lines.length > 1 ? [`${label}:`, ...lines.map((line) => `- ${line}`)].join('\n') : `${label}: ${lines[0] ?? 'none'}`;
}

/** Who has a case, in a table and in a line. */
export function nameOfAssignee(assignee: CaseAssignee, nameOf: NameOfCaseUser): string {
  switch (assignee.kind) {
    case 'execution':
      return 'the run';
    case 'user':
      return nameOf(assignee.user);
    case 'nobody':
      return 'nobody';
  }
}

/** Who wrote something, or null for the platform itself. */
export function nameOfCaseAuthor(author: CaseAuthor, nameOf: NameOfCaseUser): string | null {
  switch (author.kind) {
    case 'engine':
      return null;
    case 'user':
      return author.name;
    case 'step':
      return `step ${author.step}`;
    case 'agent':
      return `agent ${author.agent}`;
    case 'cloud-api':
      return author.onBehalfOf === null ? author.task : `${author.task}, on behalf of ${nameOf(author.onBehalfOf)}`;
  }
}

function isKnown(type: string): type is CaseEventType {
  return Object.hasOwn(LINES, type);
}

function openedBy({ source, name, startedBy }: CaseEventPayloads['CaseOpened']['trigger'], nameOf: NameOfCaseUser): string {
  switch (source) {
    case 'api':
      return `Opened through the API${byAuthor(startedBy, nameOf)}`;
    case 'schedule':
      return hasName(name) ? `Opened by the schedule "${name}"` : 'Opened by a schedule';
    case 'event':
      return hasName(name) ? `Opened by the event trigger "${name}"` : 'Opened by an event trigger';
    case 'whatsapp':
      return 'Opened by a WhatsApp message';
    case 'conversation':
      return `Opened in a conversation with Walde${byAuthor(startedBy, nameOf)}`;
    default:
      return 'Opened';
  }
}

function hasName(name: string | null | undefined): name is string {
  return name !== null && name !== undefined;
}

function statusLine({ status, reason, resolution }: CaseEventPayloads['StatusSet']): string {
  const because = reason === null ? '' : `: ${reason}`;
  if (status === 'resolved') {
    return `Resolved${resolution === null ? '' : ` as ${resolution}`}${because}`;
  }
  // Nothing but reopening gives a case this status with an event of its own.
  return status === 'open' ? `Reopened${because}` : `Status set to ${status}${because}`;
}

/** The line with who made the change, unless the platform did or the line names that person already. */
function signed(line: string, { event: { author }, nameOf }: EventScene, named: CaseUser | null = null): string {
  const name = nameOfCaseAuthor(author, nameOf);
  const isNamed = author.kind === 'user' && named !== null && isSameUser(author.user, named);
  return name === null || isNamed ? line : `${line} · ${name}`;
}

function isSameUser(a: CaseUser, b: CaseUser): boolean {
  return a.userId === b.userId && (a.scope === 'pool' ? b.scope === 'pool' && a.pool === b.pool : b.scope === 'walde');
}

function byAuthor(author: CaseAuthor, nameOf: NameOfCaseUser): string {
  const name = nameOfCaseAuthor(author, nameOf);
  return name === null ? '' : ` by ${name}`;
}

function stepOf({ source }: WaldeCaseEvent): string {
  return source?.step ?? 'A step';
}

/** What a step waits for. The label of a timer and of a callback is the key of the step, which the line names already. */
function objectOfWait({ kind, label }: CaseEventPayloads['WaitStarted']['waitsFor']): string {
  switch (kind) {
    case 'timer':
      return '';
    case 'callback':
      return ' for an answer';
    default:
      return ` for ${label}`;
  }
}

function attemptOf({ source }: WaldeCaseEvent): number {
  return source?.attempt ?? 1;
}

function lasting(word: 'in' | 'after', startedAt: string | null, endedAt: string): string {
  const duration = startedAt === null ? undefined : formatDuration(startedAt, endedAt);
  return duration === undefined ? '' : ` ${word} ${duration}`;
}

/** Only the time on the day of the event, whose heading names it, because a retry can also be hours away. */
function nextAttempt(retryAt: string | null | undefined, failedAt: string, timeZone: string | undefined): string {
  if (retryAt === null || retryAt === undefined) {
    return '';
  }
  const isSameDay = formatDay(retryAt, timeZone) === formatDay(failedAt, timeZone);
  return `, next attempt at ${isSameDay ? formatClockTime(retryAt, timeZone) : formatFullTime(retryAt, timeZone)}`;
}
