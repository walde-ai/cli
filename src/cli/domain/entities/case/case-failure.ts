import { WaldeAuthenticationError, WaldeCaseError, WaldeValidationError, WaldeWorkflowError } from '@walde.ai/sdk';

import { accessHintOf } from '@/cli/domain/utils/access-hint';

/** A failure in the words of a command: what went wrong and, on a second line, what helps. */
export interface CaseFailure {
  readonly message: string;
  readonly hint: string | null;
}

/** What a message can need to know about the command that failed. */
export interface FailedCaseCommand {
  /** The case it is about, or null for a command on all of them. */
  readonly name: string | null;
  /** Null for the cases of `walde dev`. */
  readonly siteId: string | null;
}

/** The code in front of the platform's sentence. The SDK removes it for the reasons it knows and leaves it for the others. */
const CODE = /^[a-z-]+\/[a-z-]+:\s*/;

/**
 * What the platform refused, or null for a failure that is no refusal, such
 * as a lost connection or an expired sign-in: those print as for every
 * command.
 */
export function caseFailureOf(error: unknown, command: FailedCaseCommand): CaseFailure | null {
  if (error instanceof WaldeCaseError) {
    return { message: messageOf(error, command), hint: error.reason === 'already-taken' ? 'Assign it with assign({ user }) of the admin SDK.' : null };
  }
  if (isForbidden(error)) {
    return { message: withoutCode(error.message), hint: accessHintOf(error.message) ?? roleHintOf(error.message) };
  }
  if (error instanceof WaldeWorkflowError) {
    return { message: error.message, hint: null };
  }
  if (error instanceof WaldeValidationError) {
    return { message: withoutCode(error.message), hint: null };
  }
  return null;
}

/** Only this 403 is about the role. Others come from in front of the platform and say nothing about it. */
function roleHintOf(message: string): string | null {
  return message.includes('home.case.') ? 'Members can list, read and comment. Everything else needs a root user.' : null;
}

/** Whether the caller may not do what was asked. */
export function isForbidden(error: unknown): error is WaldeAuthenticationError {
  return error instanceof WaldeAuthenticationError && error.details?.statusCode === 403;
}

function messageOf({ reason, message }: WaldeCaseError, { name, siteId }: FailedCaseCommand): string {
  if (reason !== 'not-found' || name === null) {
    return message;
  }
  return siteId === null ? `No case ${name} in the local cases of this project.` : `No case ${name} on site '${siteId}'.`;
}

function withoutCode(message: string): string {
  return message.replace(CODE, '');
}
