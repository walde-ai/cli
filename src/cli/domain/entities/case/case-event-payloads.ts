import type { CaseAssignee, CaseAuthor, CaseResolution, CaseStatus } from '@walde.ai/sdk';

interface StepTimes {
  /** Null when the step's own work did not begin. */
  readonly startedAt: string | null;
  readonly endedAt: string;
}

interface StepEnd extends StepTimes {
  /** When the next attempt starts, as planned when this one ended, or null when none follows. Events of an earlier platform have none. */
  readonly retryAt?: string | null;
}

interface CaseTriggerView {
  readonly source: string;
  /** The name of the schedule or of the event trigger, or null. Events of an earlier platform have none. */
  readonly name?: string | null;
  readonly startedBy: CaseAuthor;
}

/** A value of a changed request. Each side has one line for each entry of a list, and none when there was no value. */
interface ChangedRequestField {
  readonly label: string;
  readonly before: readonly string[];
  readonly after: readonly string[];
}

interface ByAuthor {
  readonly by: CaseAuthor;
}

/** What the timeline reads of each type of event. The platform sends more, and it can send a type that is not here. */
export interface CaseEventPayloads {
  readonly CaseOpened: { readonly intent: string; readonly trigger: CaseTriggerView };
  readonly ExecutionStarted: { readonly workflow: string; readonly version: number };
  readonly ExecutionSucceeded: { readonly ending: { readonly kind: 'end' } | { readonly kind: 'escalate'; readonly reason: string } };
  readonly ExecutionFailed: { readonly error: string };
  readonly StepSucceeded: StepTimes;
  readonly StepFailed: StepEnd & { readonly error: string };
  readonly StepTimedOut: StepEnd;
  /** The kind is `timer`, `callback`, `human`, or one of a newer platform. */
  readonly WaitStarted: { readonly waitsFor: { readonly kind: string; readonly label: string }; readonly until: string | null };
  readonly SignalReceived: { readonly from: string };
  readonly TimerFired: { readonly purpose: 'wait' | 'timeout' };
  readonly Paused: ByAuthor & { readonly reason: string };
  readonly Resumed: ByAuthor;
  readonly Cancelled: ByAuthor;
  readonly StateRestored: ByAuthor;
  readonly RequestChanged: ByAuthor & { readonly changes: readonly ChangedRequestField[] };
  readonly VersionUpgraded: { readonly fromVersion: number; readonly toVersion: number };
  readonly VersionUpgradeSkipped: { readonly fromVersion: number; readonly reason: string };
  readonly AssigneeSet: { readonly assignee: CaseAssignee };
  readonly StatusSet: { readonly status: CaseStatus; readonly reason: string | null; readonly resolution: CaseResolution | null };
  readonly TitleSet: { readonly title: string };
  readonly CategorySet: { readonly category: string };
  readonly TagSet: { readonly key: string; readonly value: string };
  readonly TagRemoved: { readonly key: string };
  readonly FileAttached: { readonly name: string; readonly sizeBytes: number };
  /** The text is null when the comment was taken back. */
  readonly CommentAdded: { readonly kind: 'note' | 'decision' | 'problem'; readonly text: string | null };
  readonly CommentRetracted: Readonly<Record<string, unknown>>;
}
