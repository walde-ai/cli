import type { CaseChannel, DownloadedCaseFile, StartedExecution, WaldeCase, WaldeCaseAttempt, WaldeCaseExecution, WaldeCaseFile, WaldeCustomerDeletion } from '@walde.ai/sdk';

import { CASE_ATTEMPTS_SHOWN } from '@/cli/domain/entities/case/case-command-limits';
import type { CaseFailure } from '@/cli/domain/entities/case/case-failure';
import type { CaseCommentKind } from '@/cli/domain/entities/case/case-options';
import { nameOfReference } from '@/cli/domain/entities/case/parse-case-argument';
import { nameOfAttempt } from '@/cli/domain/entities/case/select-attempt';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { ITerminalComponent } from '@/cli/domain/ports/presenters/components/i-terminal-component';
import type {
  CaseStepReached,
  CaseStepValue,
  CustomerToDelete,
  ICasePresenter,
  NameOfCaseUser,
  PresentCaseEventsInput,
  PresentCaseFilesInput,
  PresentCaseInput,
  PresentCaseResolvedInput,
  PresentCasesInput,
  PresentCaseStepInput,
  PresentCaseUpdatedInput,
  PresentRunMovedBeforeInput,
  PresentRunMovedInput,
  RepeatedByMove,
  RunToEnd,
  RunToMove,
} from '@/cli/domain/ports/presenters/i-case-presenter';
import { wrapLine } from '@/cli/domain/utils/terminal-lines';
import { cutText, printableBlock, printableJson, printableText } from '@/cli/domain/utils/terminal-text';
import { formatClockTime, formatDay, formatDuration, formatFullTime, formatTableTime } from '@/cli/domain/utils/terminal-time';

import { tableLines } from './case-table';
import { CliTheme } from './cli-theme';
import { describeCaseEvent, nameOfAssignee, nameOfCaseAuthor } from './describe-case-event';
import { renderStartedExecution } from './render-started-execution';

const TITLE_CHARACTERS = 28;
const REASON_CHARACTERS = 40;

const ABSENT = '—';

/** Where the values of `walde case show` start. */
const FIELD_WIDTH = 13;
/** Where the values below a success line start, behind two spaces. */
const DETAIL_WIDTH = 11;
/** Where the text of an event starts: behind `10:13:55` and two spaces. */
const EVENT_INDENT = ' '.repeat(10);
const DETAIL_INDENT = '  ';

const MICRO_CREDITS_PER_CREDIT = 1_000_000;

const COMMENT_NAMES: { readonly [K in CaseCommentKind]: string } = { note: 'a note', decision: 'a decision', problem: 'a problem' };

type Paint = (text: string) => string;

interface LineOptions {
  /** What the rest of a line starts with when the terminal is too narrow for it. */
  readonly indent?: string;
  readonly paint?: Paint;
}

const PLAIN: Paint = (text) => text;

export interface CasePresenterDependencies {
  readonly terminal: ITerminalComponent;
  readonly prompt: IPromptComponent;
  /** The zone of the times; the machine's own by default. */
  readonly timeZone?: string;
}

/**
 * The output of `walde case`. Everything leaves through `line`, `unbroken`,
 * `block`, `aside`, `presentJson`, `presentJsonLine`, `presentRunStarted` and
 * `ask`, which make a text safe to print. The rest of the class puts
 * the texts together, and they can hold what a stranger wrote.
 */
export class CasePresenterV1 implements ICasePresenter {
  constructor(private readonly dependencies: CasePresenterDependencies) {}

  presentJson(value: unknown): void {
    this.dependencies.terminal.print(printableJson(value, 'lines'));
  }

  presentJsonLine(value: unknown): void {
    this.dependencies.terminal.print(printableJson(value, 'one-line'));
  }

  presentCases({ cases, filtered, nextCommand, nameOf }: PresentCasesInput): void {
    if (cases.length > 0) {
      this.table(['CASE', 'TITLE', 'STATUS', 'SINCE', 'ASSIGNEE', 'CATEGORY', 'REASON'], cases.map((found) => this.rowOf(found, nameOf)));
    } else if (nextCommand !== null) {
      this.line('No cases found so far, and the search is not finished.');
    } else {
      this.line(filtered ? 'No cases match these filters.' : 'No cases found.');
    }
    if (nextCommand !== null) {
      if (cases.length > 0) {
        this.line('');
      }
      this.unbroken(`More cases: ${nextCommand}`, CliTheme.soft);
    }
  }

  presentCase({ found, execution, reached, nameOf }: PresentCaseInput): void {
    const { reference, title, statusReason, assignee, category, tags, openedAt, updatedAt, id } = found;
    const requester = requesterOf(found, nameOf);
    this.line(`${nameOfReference(reference)} ${title}`, { paint: CliTheme.accent });
    this.line('');
    this.field('Status', `${statusOf(found)} since ${this.fullTime(found.statusSince)}`);
    if (statusReason !== null) {
      this.field('Reason', statusReason);
    }
    this.field('Assignee', nameOfAssignee(assignee, nameOf));
    this.field('Category', category ?? ABSENT);
    // One line each: a value can hold what looks like the next tag.
    Object.entries(tags).forEach(([key, value], index) => this.field(index === 0 ? 'Tags' : '', `${key}=${value}`));
    if (requester !== null) {
      this.field('Requester', requester);
    }
    this.field('Opened', this.fullTime(openedAt));
    this.field('Updated', this.fullTime(updatedAt));
    this.presentRun({ found, execution, reached });
    this.field('Id', id);
  }

  presentTimeline({ reference, title }: WaldeCase): void {
    const zone = this.dependencies.timeZone ?? new Intl.DateTimeFormat().resolvedOptions().timeZone;
    this.line(`${nameOfReference(reference)} ${title} · times in ${zone}`, { paint: CliTheme.accent });
  }

  presentEvents({ events, previous, nameOf }: PresentCaseEventsInput): void {
    const { timeZone } = this.dependencies;
    let day = previous === null ? null : formatDay(previous.at, timeZone);
    for (const event of events) {
      const { line, text } = describeCaseEvent(event, { nameOf, timeZone });
      const next = formatDay(event.at, timeZone);
      if (next !== day) {
        this.line('');
        this.line(next, { paint: CliTheme.accent });
        day = next;
      }
      this.line(`${formatClockTime(event.at, timeZone)}  ${line}`, { indent: EVENT_INDENT });
      if (text !== null) {
        this.block(text, EVENT_INDENT);
      }
    }
  }

  presentNoEvents(channel: CaseChannel | null): void {
    this.line('');
    this.line(channel === null ? 'No events.' : `No ${channel} events.`);
  }

  presentConnectionLost(): void {
    this.aside('Connection lost. Trying again…');
  }

  presentStep({ runId, attempts, chosen, input, output }: PresentCaseStepInput): void {
    this.line(`${chosen.step} · attempt ${numberAmong(attempts, chosen)} · ${endOf(chosen)}`, { paint: CliTheme.accent });
    this.line(`Run ${runId} · started ${this.fullTime(chosen.startedAt)}`);
    // An attempt of an earlier platform has no such field.
    const task = chosen.task ?? null;
    if (task !== null) {
      this.line(`Task ${task.name}@${task.version}`);
    }
    // An attempt of an earlier platform has no such field.
    const retryAt = chosen.retryAt ?? null;
    if (retryAt !== null) {
      this.line(`Next attempt at ${this.fullTime(retryAt)}`);
    }
    if (attempts.length > 1) {
      this.line('');
      this.table(['ATTEMPT', 'STATUS', 'STARTED', 'ERROR'], attempts.slice(-CASE_ATTEMPTS_SHOWN).map((attempt) => [
        nameOfAttempt(attempt),
        nameOfStatus(attempt.status),
        formatTableTime(attempt.startedAt, this.dependencies.timeZone),
        attempt.error === null ? ABSENT : cutText(printableText(attempt.error.message), REASON_CHARACTERS),
      ]));
    }
    this.value('Input', input, 'none');
    if (chosen.error === null) {
      this.value('Output', output, chosen.status === 'running' ? 'none yet' : 'none');
    } else {
      this.heading('Error');
      this.line(`${chosen.error.code}: ${chosen.error.message}`, { indent: DETAIL_INDENT });
    }
    // An attempt of an earlier platform has no such field.
    const droppedPosts = chosen.droppedPosts ?? [];
    if (droppedPosts.length > 0) {
      this.heading('Not posted');
      droppedPosts.forEach(({ kind, message }) => this.line(`${kind}: ${message}`, { indent: DETAIL_INDENT }));
    }
  }

  presentCommentAdded({ name, kind }: { readonly name: string; readonly kind: CaseCommentKind }): void {
    this.success(`Added ${COMMENT_NAMES[kind]} to case ${name}`);
  }

  presentCaseUpdated({ found, changed }: PresentCaseUpdatedInput): void {
    const { reference, status, statusReason, title, category, tags } = found;
    this.success(`Updated case ${nameOfReference(reference)}`);
    if (changed.status) {
      this.detail('Status:', statusReason === null ? status : `${status}: ${statusReason}`);
    }
    if (changed.title) {
      this.detail('Title:', title);
    }
    if (changed.category) {
      this.detail('Category:', category ?? ABSENT);
    }
    changed.tags.forEach((key) => this.detail('Tag:', `${key}=${tags[key]}`));
  }

  presentCaseTaken({ reference }: WaldeCase): void {
    this.success(`Case ${nameOfReference(reference)} is assigned to you`);
  }

  async requestResolveConfirmation({ reference, latestExecution: { workflow } }: WaldeCase): Promise<boolean> {
    return this.ask(`${workflow} is still running on case ${nameOfReference(reference)}. Resolving the case cancels the run. Resolve it?`);
  }

  presentCaseNotResolved({ reference }: WaldeCase): void {
    this.line(`Case ${nameOfReference(reference)} was not resolved.`);
  }

  presentCaseResolved({ resolved, resolution, runCancelled }: PresentCaseResolvedInput): void {
    this.success(`Resolved case ${nameOfReference(resolved.reference)} as ${resolution}`);
    if (runCancelled) {
      this.line(`${DETAIL_INDENT}The run of ${resolved.latestExecution.workflow} was cancelled.`, { indent: DETAIL_INDENT });
    }
  }

  presentCaseReopened({ reference }: WaldeCase): void {
    this.success(`Reopened case ${nameOfReference(reference)}`);
  }

  async requestDeleteConfirmation({ reference }: WaldeCase): Promise<boolean> {
    return this.ask(`Permanently delete case ${nameOfReference(reference)} with its runs, comments and files?`);
  }

  presentCaseNotDeleted(): void {
    this.line('Deletion cancelled.');
  }

  presentCaseDeleted({ reference }: Pick<WaldeCase, 'reference'>): void {
    this.success(`Deleted case ${nameOfReference(reference)}`);
  }

  presentNoCasesOfCustomer(customer: string): void {
    this.line(`No cases were opened by ${customer} on this site. Identifiers must match exactly.`);
  }

  async requestDeleteCustomerConfirmation({ customer, cases, activeRuns }: CustomerToDelete): Promise<boolean> {
    const question = `Permanently delete ${countOfCases(cases)} opened by ${customer} on this site, with ${cases === 1 ? 'its' : 'their'} runs, comments and files?`;
    return this.ask(activeRuns === 0 ? question : `${question} ${activeRunsOf({ cases, activeRuns })}, which will be cancelled.`);
  }

  presentCustomerDeletionStarted({ cases, statusCommand }: { readonly cases: number; readonly statusCommand: string }): void {
    this.success(`Deleting ${countOfCases(cases)}. This continues without the command and ends in about two hours.`);
    this.unbroken(`${DETAIL_INDENT}Progress: ${statusCommand}`, CliTheme.soft);
  }

  presentCustomerDeletion({ id, found, deleted, completedAt }: WaldeCustomerDeletion): void {
    const progress = completedAt === null
      ? `running · ${countOfCases(found)} found, ${deleted} deleted`
      : `completed ${this.fullTime(completedAt)} · ${countOfCases(deleted)} deleted`;
    this.line(`Deletion ${id} · ${progress}`, { indent: DETAIL_INDENT });
  }

  presentRunPaused({ paused, running }: { readonly paused: WaldeCase; readonly running: string | null }): void {
    this.success(`Paused ${runOf(paused)}`);
    if (running !== null) {
      this.line(`${DETAIL_INDENT}${running} is still running. Its result is kept, and nothing follows until you resume.`, { indent: DETAIL_INDENT });
    }
  }

  presentRunResumed(resumed: WaldeCase): void {
    this.success(`Resumed ${runOf(resumed)}`);
  }

  async requestCancelConfirmation({ name, workflow }: RunToEnd): Promise<boolean> {
    return this.ask(`Cancel the run of ${workflow} on case ${name}? It cannot continue, and the case is resolved as cancelled. A step that is still working goes on until it stops: a container for up to two minutes, a function until it returns.`);
  }

  presentRunNotCancelled(): void {
    this.line('The run was not cancelled.');
  }

  presentRunCancelled(cancelled: WaldeCase): void {
    this.success(`Cancelled ${runOf(cancelled)}`);
  }

  async requestRestoreConfirmation({ name, attempt }: { readonly name: string; readonly attempt: WaldeCaseAttempt }): Promise<boolean> {
    const target = `${attempt.step} (attempt ${nameOfAttempt(attempt)})`;
    return this.ask(`Restore the run of case ${name} to before ${target}? This step and all later ones run again. Orders, messages and other effects are not undone. A step that is still working goes on beside the new one: a container for up to two minutes, a function until it returns.`);
  }

  presentRunNotRestored(): void {
    this.line('The run was not restored.');
  }

  presentRunRestored({ restored, step }: { readonly restored: WaldeCase; readonly step: string }): void {
    this.success(`Restored ${runOf(restored)} to before ${step}`);
  }

  async requestMoveConfirmation({ name, workflow, version, repeated }: RunToMove): Promise<boolean> {
    const target = version === null ? `the current version of ${workflow}` : `${workflow}@${version}`;
    return this.ask(`Move the run of case ${name} to ${target}?${repeated === null ? '' : ` ${warningOf(repeated)}`}`);
  }

  presentRunNotMoved(): void {
    this.line('The run was not moved.');
  }

  presentRunMoved({ moved, version, resumed, resumeCommand }: PresentRunMovedInput): void {
    this.success(`Moved ${runOf(moved)} to version ${version}`);
    if (resumed) {
      this.presentRunResumed(moved);
    } else {
      this.unbroken(`${DETAIL_INDENT}It is still paused: ${resumeCommand}`, PLAIN);
    }
  }

  presentRunMovedBefore({ version, resumeCommand }: PresentRunMovedBeforeInput): void {
    if (resumeCommand === null) {
      this.line(`The run is on version ${version} already, and it is not paused.`);
    } else {
      this.unbroken(`The run is on version ${version} already. It is still paused: ${resumeCommand}`, PLAIN);
    }
  }

  /** The output of `walde workflow start`, which makes its texts safe itself. */
  presentRunStarted(input: { readonly workflow: string; readonly started: StartedExecution }): void {
    this.dependencies.terminal.print(renderStartedExecution(input));
  }

  presentCaseFiles({ name, files, nameOf }: PresentCaseFilesInput): void {
    if (files.length === 0) {
      this.line(`No files in case ${name}.`);
      return;
    }
    this.table(['ID', 'NAME', 'TYPE', 'SIZE', 'ATTACHED', 'BY'], files.map((file) => [
      file.id,
      file.name,
      file.contentType,
      String(file.sizeBytes),
      formatTableTime(file.attachedAt, this.dependencies.timeZone),
      nameOfCaseAuthor(file.author, nameOf) ?? ABSENT,
    ]));
  }

  presentCaseFileDownloaded({ name, file, destPath }: DownloadedCaseFile & { readonly name: string }): void {
    this.success(`Downloaded ${file.name} from case ${name} to ${destPath}`);
  }

  presentCaseFileAttached({ name, file }: { readonly name: string; readonly file: WaldeCaseFile }): void {
    this.success(`Attached ${file.name} to case ${name}`);
    this.line(`${DETAIL_INDENT}File: ${file.id}`, { indent: DETAIL_INDENT });
  }

  presentFailure({ message, hint }: CaseFailure): void {
    this.aside(`✗ ${message}`, CliTheme.error);
    if (hint !== null) {
      this.aside(`${DETAIL_INDENT}${hint}`);
    }
    this.dependencies.terminal.fail();
  }

  /** The run and its step. A caller who may not read runs sees what the case itself says about the latest one. */
  private presentRun({ found: { latestExecution }, execution, reached }: Pick<PresentCaseInput, 'found' | 'execution' | 'reached'>): void {
    if (execution === null) {
      this.field('Run', `${latestExecution.workflow} · ${latestExecution.state} · started ${this.fullTime(latestExecution.startedAt)}`);
      return;
    }
    const { workflow, version, status, startedAt, cost } = execution;
    const step = stepLine(execution, reached);
    this.field('Run', `${workflow} version ${version} · ${status} · started ${this.fullTime(startedAt)}`);
    if (step !== null) {
      this.field('Step', step);
    }
    if (cost !== undefined) {
      this.field('Cost', formatCredits(cost.totalMicroCredits));
    }
  }

  private rowOf({ reference, title, status, statusSince, assignee, category, statusReason }: WaldeCase, nameOf: NameOfCaseUser): readonly string[] {
    return [
      nameOfReference(reference),
      cutText(printableText(title), TITLE_CHARACTERS),
      status,
      formatTableTime(statusSince, this.dependencies.timeZone),
      nameOfAssignee(assignee, nameOf),
      category ?? ABSENT,
      statusReason === null ? ABSENT : cutText(printableText(statusReason), REASON_CHARACTERS),
    ];
  }

  private fullTime(iso: string): string {
    return formatFullTime(iso, this.dependencies.timeZone);
  }

  private field(label: string, value: string): void {
    this.line(`${label.padEnd(FIELD_WIDTH)}${value}`, { indent: ' '.repeat(FIELD_WIDTH) });
  }

  private detail(label: string, value: string): void {
    this.line(`${DETAIL_INDENT}${label.padEnd(DETAIL_WIDTH)}${value}`, { indent: ' '.repeat(DETAIL_INDENT.length + DETAIL_WIDTH) });
  }

  /** No is the answer of somebody who only presses enter. */
  private async ask(question: string): Promise<boolean> {
    return this.dependencies.prompt.confirm(printableText(question), false, { skipFlag: '--confirm' });
  }

  private success(text: string): void {
    this.line(`✓ ${text}`, { indent: DETAIL_INDENT, paint: CliTheme.accent });
  }

  private heading(text: string): void {
    this.line('');
    this.line(text, { paint: CliTheme.accent });
  }

  private value(name: string, held: CaseStepValue | null, absence: string): void {
    this.heading(name);
    if (held === null) {
      this.line(absence);
    } else {
      this.presentJson(held.value);
    }
  }

  private table(head: readonly string[], rows: readonly (readonly string[])[]): void {
    tableLines(head, rows).forEach((row, index) => this.line(row, { indent: DETAIL_INDENT, paint: index === 0 ? CliTheme.accent : PLAIN }));
  }

  private line(text: string, { indent = '', paint = PLAIN }: LineOptions = {}): void {
    const { terminal } = this.dependencies;
    wrapLine(printableText(text), { indent, width: terminal.columns }).forEach((line) => terminal.print(paint(line)));
  }

  /** A command to copy, which must stay one line however long it is. */
  private unbroken(text: string, paint: Paint): void {
    this.dependencies.terminal.print(paint(printableText(text)));
  }

  private block(text: string, indent: string): void {
    const { terminal } = this.dependencies;
    printableBlock(text, indent).split('\n')
      .flatMap((line) => wrapLine(line, { indent, width: terminal.columns }))
      .forEach((line) => terminal.print(line));
  }

  private aside(text: string, paint: Paint = PLAIN): void {
    const { terminal } = this.dependencies;
    wrapLine(printableText(text), { indent: DETAIL_INDENT, width: terminal.columns }).forEach((line) => terminal.printAside(paint(line)));
  }
}

function countOfCases(count: number): string {
  return `${count} ${count === 1 ? 'case' : 'cases'}`;
}

function activeRunsOf({ cases, activeRuns }: Pick<CustomerToDelete, 'cases' | 'activeRuns'>): string {
  if (cases === 1) {
    return 'It has an active run';
  }
  return activeRuns === 1 ? '1 of them has an active run' : `${activeRuns} of them have an active run`;
}

function runOf({ reference, latestExecution: { workflow } }: WaldeCase): string {
  return `the run of ${workflow} on case ${nameOfReference(reference)}`;
}

function warningOf(repeated: RepeatedByMove): string {
  if (repeated.kind === 'retry') {
    return 'The step starts again as new, so what its earlier attempts did can happen twice.';
  }
  const { step, finished } = repeated;
  const items = finished === 1 ? 'the finished item runs' : `the ${finished} finished items run`;
  return `The list of ${step} starts again from its first item, and ${items} a second time.`;
}

function statusOf({ status, resolution }: WaldeCase): string {
  return status === 'resolved' && resolution !== null ? `resolved as ${resolution}` : status;
}

function requesterOf({ requester }: WaldeCase, nameOf: NameOfCaseUser): string | null {
  switch (requester.kind) {
    case 'user':
      return nameOf(requester.user);
    case 'external':
      return requester.identifier;
    case 'none':
      return null;
  }
}

/** Null when the run has ended and left no step to name. */
function stepLine({ status }: WaldeCaseExecution, reached: CaseStepReached | null): string | null {
  if (reached === null) {
    return status === 'succeeded' ? null : 'not started yet';
  }
  const { step, attempt, status: attemptStatus } = reached;
  if (attemptStatus === 'none') {
    return `${step} · not started yet`;
  }
  return `${step} · ${nameOfStatus(attemptStatus)}${attempt > 1 ? `, attempt ${attempt}` : ''}`;
}

function nameOfStatus(status: WaldeCaseAttempt['status']): string {
  return status === 'timed-out' ? 'timed out' : status;
}

function endOf({ status, startedAt, endedAt }: WaldeCaseAttempt): string {
  const duration = endedAt === null ? undefined : formatDuration(startedAt, endedAt);
  if (duration === undefined) {
    return nameOfStatus(status);
  }
  return `${nameOfStatus(status)} ${status === 'succeeded' ? 'in' : 'after'} ${duration}`;
}

/** The number of an attempt, or its exact name when the run came to the step more than once or repeated it. */
function numberAmong(attempts: readonly WaldeCaseAttempt[], chosen: WaldeCaseAttempt): string {
  const isOnlyVisit = attempts.every(({ entry, iteration }) => entry === chosen.entry && iteration === chosen.iteration);
  return isOnlyVisit ? String(chosen.attempt) : nameOfAttempt(chosen);
}

/** `2.41 c`. A cost that rounds to nothing is not printed as free. */
function formatCredits(microCredits: number): string {
  const credits = (microCredits / MICRO_CREDITS_PER_CREDIT).toFixed(2);
  return microCredits > 0 && Number(credits) === 0 ? '<0.01 c' : `${credits} c`;
}
