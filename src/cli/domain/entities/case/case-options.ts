import type { CaseChannel, CaseCommentParams, CaseResolution, CaseStatus, CaseStatusParams } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

import { CASE_LIST_MAX_LIMIT } from './case-command-limits';

export type CaseCommentKind = NonNullable<CaseCommentParams['kind']>;

interface Choice<T extends string> {
  readonly values: readonly T[];
  readonly refusal: string;
}

const STATUS: Choice<CaseStatus> = {
  values: ['open', 'in-work', 'pending', 'escalated', 'resolved'],
  refusal: '--status must be open, in-work, pending, escalated or resolved.',
};

const NEW_STATUS: Choice<CaseStatusParams['status']> = {
  values: ['in-work', 'pending', 'escalated'],
  refusal: '--status must be in-work, pending or escalated. Use walde case resolve or walde case reopen for the others.',
};

const CHANNEL: Choice<CaseChannel> = {
  values: ['activity', 'worklog'],
  refusal: '--channel must be activity or worklog.',
};

const COMMENT_KIND: Choice<CaseCommentKind> = {
  values: ['note', 'decision', 'problem'],
  refusal: '--kind must be note, decision or problem.',
};

const RESOLUTION: Choice<CaseResolution> = {
  values: ['completed', 'duplicate', 'cancelled', 'no-action'],
  refusal: '--resolution must be completed, duplicate, cancelled or no-action.',
};

function choose<T extends string>(option: string, { values, refusal }: Choice<T>): T {
  const chosen = values.find((value) => value === option);
  if (chosen === undefined) {
    throw new UserError(refusal);
  }
  return chosen;
}

/** A status to filter by. */
export function parseStatusFilter(option: string): CaseStatus {
  return choose(option, STATUS);
}

/** A status that `walde case set` gives a case, with the reason that it needs or must not have. */
export function parseNewStatus({ status, reason }: { readonly status?: string; readonly reason?: string }): CaseStatusParams | null {
  const chosen = status === undefined ? null : choose(status, NEW_STATUS);
  if (chosen === 'pending' || chosen === 'escalated') {
    if (reason === undefined) {
      throw new UserError(`--status ${chosen} needs --reason <text>.`);
    }
    return { status: chosen, reason };
  }
  if (reason !== undefined) {
    throw new UserError('--reason goes with --status pending or --status escalated.');
  }
  return chosen === null ? null : { status: chosen };
}

export function parseChannelOption(option: string): CaseChannel {
  return choose(option, CHANNEL);
}

export function parseCommentKindOption(option: string): CaseCommentKind {
  return choose(option, COMMENT_KIND);
}

export function parseResolutionOption(option: string): CaseResolution {
  return choose(option, RESOLUTION);
}

export function parseCaseLimitOption(option: string): number {
  const limit = /^\d{1,3}$/.test(option) ? Number(option) : 0;
  if (limit < 1 || limit > CASE_LIST_MAX_LIMIT) {
    throw new UserError(`--limit must be an integer from 1 to ${CASE_LIST_MAX_LIMIT}.`);
  }
  return limit;
}
