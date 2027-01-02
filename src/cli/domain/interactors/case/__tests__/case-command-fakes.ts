import {
  SiteCaseFuture,
  SiteCasesFuture,
  SiteCloudVersionsFuture,
  WaldeAuthenticationError,
  type CaseAdminRepository,
  type CaseChainDependencies,
  type SiteVersionsRepository,
  type WaldeCase,
  type WaldeCaseAttempt,
  type WaldeCaseEvent,
  type WaldeCaseExecution,
} from '@walde.ai/sdk';

import type { CaseTargetOptions, ICaseTargetResolver, SiteCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { CaseCommand } from '../case-command';

export const SITE = 'site-1';
export const CASE_ID = '01KD5T7Q2M8Z4V6N3X9R1C0WBH';
export const RUN = '01KD5T7Q2N5K7J9M1P3R5T7V9X';

/** What an operation answers: a value, an error to throw, or a function of its members and of how often it was asked before. */
export type Answer = unknown | Error | ((members: Record<string, unknown>, before: number) => unknown);

export interface CaseCommandSetup {
  readonly command: CaseCommand<SiteCaseTarget>;
  readonly presenter: ICasePresenter;
  /** Every request to the platform: the case or null, the operation and its members. */
  readonly requests: readonly (readonly [string | null, string, Record<string, unknown>])[];
  /** Everything that was presented: the method and what it received. */
  readonly output: readonly (readonly [string, ...unknown[]])[];
  readonly resolvedWith: readonly CaseTargetOptions[];
}

/**
 * A command over the real chains of the SDK, with a repository that answers
 * from a script. An operation without an answer fails the test.
 */
export function setupCaseCommand(answers: Record<string, Answer>, chains: Partial<CaseChainDependencies> = {}, replies: Partial<ICasePresenter> = {}): CaseCommandSetup {
  const requests: [string | null, string, Record<string, unknown>][] = [];
  const output: [string, ...unknown[]][] = [];
  const resolvedWith: CaseTargetOptions[] = [];

  const ask = async (named: string | null, op: string, members: Record<string, unknown>): Promise<never> => {
    const before = requests.filter(([, asked]) => asked === op).length;
    requests.push([named, op, members]);
    if (!(op in answers)) {
      throw new Error(`The test has no answer for ${op}`);
    }
    const scripted = answers[op];
    const answer: unknown = typeof scripted === 'function' ? scripted(members, before) : scripted;
    if (answer instanceof Error) {
      throw answer;
    }
    return answer as never;
  };
  const repository: CaseAdminRepository = {
    onSite: (_siteId, op, members) => ask(null, op, members as Record<string, unknown>),
    onCase: ({ case: named }, op, members) => ask(named, op, members as Record<string, unknown>),
  };
  const unscripted = { execute: async (): Promise<never> => { throw new Error('The test has no file transfer'); } };
  const versions: SiteVersionsRepository = {
    list: (_siteId, params) => ask(null, 'list-versions', { ...params }),
    block: (_siteId, params) => ask(null, 'block', { ...params }),
    unblock: (_siteId, version) => ask(null, 'unblock', { ...version }),
  };
  const target: SiteCaseTarget = {
    siteId: SITE,
    versions: () => new SiteCloudVersionsFuture(versions, SITE),
    cases: () => new SiteCasesFuture(repository, SITE),
    case: (params) => new SiteCaseFuture({
      repository,
      attachFile: unscripted,
      downloadFile: unscripted,
      ...chains,
      address: { siteId: SITE, case: 'id' in params ? params.id : String(params.reference) },
    }),
  };
  const targets: ICaseTargetResolver<SiteCaseTarget> = {
    resolve: async (options) => {
      resolvedWith.push(options);
      return target;
    },
  };
  const presenter = new Proxy({}, {
    get: (_, method: string) => (...received: unknown[]): unknown => {
      output.push([method, ...received]);
      const reply = (replies as Record<string, ((...args: unknown[]) => unknown) | undefined>)[method];
      return reply?.(...received);
    },
  }) as ICasePresenter;
  return { command: new CaseCommand({ targets, presenter }), presenter, requests, output, resolvedWith };
}

export function forbidden(action: string): WaldeAuthenticationError {
  return new WaldeAuthenticationError(`You do not have permission to perform ${action}`, { statusCode: 403 });
}

export function caseOf(changed: Partial<WaldeCase> = {}): WaldeCase {
  return {
    id: CASE_ID,
    reference: 1042,
    siteId: SITE,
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

export function executionOf(changed: Partial<WaldeCaseExecution> = {}): WaldeCaseExecution {
  return {
    id: RUN,
    workflow: 'handle-customer-request',
    version: 4,
    status: 'succeeded',
    current: null,
    operations: ['restore'],
    latestSeq: 24,
    startedAt: '2026-12-27T09:13:55.000Z',
    updatedAt: '2026-12-27T09:14:03.000Z',
    ...changed,
  };
}

export function attemptOf(changed: Partial<WaldeCaseAttempt> = {}): WaldeCaseAttempt {
  const { step, entry, iteration, attempt } = { step: 'notifyOwner', entry: 7, iteration: 0, attempt: 1, ...changed };
  return {
    id: `${RUN}.${step}.${entry}.${iteration}.${attempt}`,
    step,
    entry,
    iteration,
    iterations: null,
    attempt,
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

export function eventOf(id: string, changed: Partial<WaldeCaseEvent> = {}): WaldeCaseEvent {
  return {
    id,
    type: 'TitleSet',
    channel: 'activity',
    at: '2026-12-27T09:13:55.000Z',
    author: { kind: 'engine' },
    payload: { title: id },
    source: null,
    retracted: false,
    ...changed,
  };
}
