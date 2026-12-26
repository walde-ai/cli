import type {
  CaseChannel,
  CaseResolution,
  CaseUser,
  DownloadedCaseFile,
  StartedExecution,
  WaldeCase,
  WaldeCaseAttempt,
  WaldeCaseEvent,
  WaldeCaseExecution,
  WaldeCaseFile,
  WaldeCustomerDeletion,
} from '@walde.ai/sdk';

import type { CaseFailure } from '@/cli/domain/entities/case/case-failure';
import type { CaseCommentKind } from '@/cli/domain/entities/case/case-options';

/** A person as the output names them. */
export type NameOfCaseUser = (user: CaseUser) => string;

export interface PresentCasesInput {
  readonly cases: readonly WaldeCase[];
  /** Whether the command had a filter, which says why nothing was found. */
  readonly filtered: boolean;
  /** The command that lists the cases after these, or null when the search is complete. */
  readonly nextCommand: string | null;
  readonly nameOf: NameOfCaseUser;
}

/** The step a run is on, or the last one of a run that succeeded. */
export type CaseStepReached = Pick<WaldeCaseAttempt, 'step' | 'attempt'> & {
  readonly status: 'none' | WaldeCaseAttempt['status'];
};

export interface PresentCaseInput {
  readonly found: WaldeCase;
  /** Null for a caller who may read cases and not runs. */
  readonly execution: WaldeCaseExecution | null;
  /** Null when the caller may not know, or the run left no step. */
  readonly reached: CaseStepReached | null;
  readonly nameOf: NameOfCaseUser;
}

export interface PresentCaseEventsInput {
  readonly events: readonly WaldeCaseEvent[];
  /** The event printed before these, or null for the first ones. */
  readonly previous: WaldeCaseEvent | null;
  readonly nameOf: NameOfCaseUser;
}

/** What a step received or answered. It can be null itself, so its absence is a null of its own. */
export interface CaseStepValue {
  readonly value: unknown;
}

export interface PresentCaseStepInput {
  readonly runId: string;
  /** Every attempt of the step in this run, in order. */
  readonly attempts: readonly WaldeCaseAttempt[];
  readonly chosen: WaldeCaseAttempt;
  readonly input: CaseStepValue | null;
  readonly output: CaseStepValue | null;
}

export interface PresentCaseUpdatedInput {
  /** The case after the change. */
  readonly found: WaldeCase;
  /** What the command changed, to print those values and no others. */
  readonly changed: {
    readonly status: boolean;
    readonly title: boolean;
    readonly category: boolean;
    /** The keys of the tags. */
    readonly tags: readonly string[];
  };
}

export interface PresentCaseResolvedInput {
  readonly resolved: WaldeCase;
  readonly resolution: CaseResolution;
  readonly runCancelled: boolean;
}

/** A run that a command is about to cancel or to move. `name` is the case as the caller gave it. */
export interface RunToEnd {
  readonly name: string;
  readonly workflow: string;
}

/** What a move runs a second time: the finished items of a list, or the step whose retry is due. */
export type RepeatedByMove =
  | { readonly kind: 'list'; readonly step: string; readonly finished: number }
  | { readonly kind: 'retry' };

export interface RunToMove extends RunToEnd {
  /** The current version of the workflow, or null when the platform names none. */
  readonly version: number | null;
  readonly repeated: RepeatedByMove | null;
}

export interface PresentRunMovedInput {
  readonly moved: WaldeCase;
  /** The version that the run is on now. */
  readonly version: number;
  readonly resumed: boolean;
  /** Continues a run that was not resumed. */
  readonly resumeCommand: string;
}

export interface PresentRunMovedBeforeInput {
  /** The version that the run is on. */
  readonly version: number;
  /** Continues the run, or null when it is not paused. */
  readonly resumeCommand: string | null;
}

/** What a command is about to delete. `customer` is the person as the caller named them. */
export interface CustomerToDelete {
  readonly customer: string;
  readonly cases: number;
  /** How many of the cases have a run that will be cancelled. */
  readonly activeRuns: number;
}

/** The answer to a command about a comment or a file holds no case, so `name` is what the caller gave: `#1042`, or an id. */
export interface PresentCaseFilesInput {
  readonly name: string;
  readonly files: readonly WaldeCaseFile[];
  readonly nameOf: NameOfCaseUser;
}

/**
 * The output of `walde case`. It receives the values as the platform answers
 * them. Many were written by strangers, so making them safe to print is the
 * presenter's work, and no caller does it before.
 */
export interface ICasePresenter {
  /** `--json`: one document. */
  presentJson(value: unknown): void;
  /** `--json` while following: one document on a line of its own. */
  presentJsonLine(value: unknown): void;
  presentCases(input: PresentCasesInput): void;
  presentCase(input: PresentCaseInput): void;
  /** What stands above the events of a case. */
  presentTimeline(found: WaldeCase): void;
  presentEvents(input: PresentCaseEventsInput): void;
  /** The channel is null when the command named none. */
  presentNoEvents(channel: CaseChannel | null): void;
  /** Following goes on, and says on stderr that it waits. */
  presentConnectionLost(): void;
  presentStep(input: PresentCaseStepInput): void;
  presentCommentAdded(input: { readonly name: string; readonly kind: CaseCommentKind }): void;
  presentCaseUpdated(input: PresentCaseUpdatedInput): void;
  presentCaseTaken(taken: WaldeCase): void;
  /** Asks whether to cancel the active run with the case. Without a terminal it throws, and names the flag that answers it. */
  requestResolveConfirmation(found: WaldeCase): Promise<boolean>;
  presentCaseNotResolved(found: WaldeCase): void;
  presentCaseResolved(input: PresentCaseResolvedInput): void;
  presentCaseReopened(reopened: WaldeCase): void;
  /** Asks whether to delete the case, and like the question of a resolution it needs a terminal. */
  requestDeleteConfirmation(found: WaldeCase): Promise<boolean>;
  presentCaseNotDeleted(): void;
  presentCaseDeleted(deleted: Pick<WaldeCase, 'reference'>): void;
  presentNoCasesOfCustomer(customer: string): void;
  /** Asks whether to delete the cases, and like the question of a resolution it needs a terminal. */
  requestDeleteCustomerConfirmation(input: CustomerToDelete): Promise<boolean>;
  /** The deletion goes on without the command, so this names the one that shows how far it is. */
  presentCustomerDeletionStarted(input: { readonly cases: number; readonly statusCommand: string }): void;
  presentCustomerDeletion(deletion: WaldeCustomerDeletion): void;
  /** `running` names the step that still runs, or is null when none does. */
  presentRunPaused(input: { readonly paused: WaldeCase; readonly running: string | null }): void;
  presentRunResumed(resumed: WaldeCase): void;
  /** Asks whether to cancel the run, and like the question of a resolution it needs a terminal. */
  requestCancelConfirmation(input: RunToEnd): Promise<boolean>;
  presentRunNotCancelled(): void;
  presentRunCancelled(cancelled: WaldeCase): void;
  requestRestoreConfirmation(input: { readonly name: string; readonly attempt: WaldeCaseAttempt }): Promise<boolean>;
  presentRunNotRestored(): void;
  presentRunRestored(input: { readonly restored: WaldeCase; readonly step: string }): void;
  requestMoveConfirmation(input: RunToMove): Promise<boolean>;
  presentRunNotMoved(): void;
  presentRunMoved(input: PresentRunMovedInput): void;
  /** The run of a refused move that is on another version all the same. */
  presentRunMovedBefore(input: PresentRunMovedBeforeInput): void;
  /** The run that a start began or, for a repeated one, had begun. */
  presentRunStarted(input: { readonly workflow: string; readonly started: StartedExecution }): void;
  presentCaseFiles(input: PresentCaseFilesInput): void;
  presentCaseFileDownloaded(input: DownloadedCaseFile & { readonly name: string }): void;
  presentCaseFileAttached(input: { readonly name: string; readonly file: WaldeCaseFile }): void;
  /** A refusal, which makes the command fail. */
  presentFailure(failure: CaseFailure): void;
}
