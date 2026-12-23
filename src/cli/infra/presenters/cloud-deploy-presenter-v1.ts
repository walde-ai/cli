import { EMPTY_CLOUD_DEPLOY_CHANGES, renderCloudDeployChanges } from '@walde.ai/sdk';
import type { CloudDeployStatus, CloudDeploySummary } from '@walde.ai/sdk';

import type { ICloudDeployPresenter } from '@/cli/domain/ports/presenters/i-cloud-deploy-presenter';

import { CliTheme } from './cli-theme';

/**
 * How long a deploy without an outcome reads "In progress": the deploy's
 * twenty-minute execution timeout, which covers its wait for the site's
 * lease, and a five-minute margin. After it the deploy reads "No outcome
 * recorded".
 */
export const CLOUD_DEPLOY_OUTCOME_WINDOW_MS = 1_500_000;

/** The width the state word is padded to in a list block: the longest word's. */
const STATE_WIDTH = 'No outcome recorded'.length;
const FIELD_WIDTH = 'Requested  '.length;

const IN_PROGRESS_SENTENCE = 'Applying the cloud code of this push...';
const NO_OUTCOME_SENTENCE = 'The platform recorded no outcome for this deploy. Push again to be sure.';

export type CloudDeployStateLabel = 'Completed' | 'Refused' | 'Failed' | 'In progress' | 'No outcome recorded';

/** Colours a state word by its meaning; the identity by default, so the formatters stay plain. */
export interface CloudDeployPaint {
  readonly accent: (text: string) => string;
  readonly error: (text: string) => string;
  readonly soft: (text: string) => string;
}

const PLAIN: CloudDeployPaint = { accent: (text) => text, error: (text) => text, soft: (text) => text };

export interface CloudDeployFormatOptions {
  /** The present, against which a deploy without an outcome is In progress or No outcome recorded. */
  readonly now: Date;
  readonly paint?: CloudDeployPaint;
}

/**
 * The state word of a deploy. A `pending` deploy requested less than
 * {@link CLOUD_DEPLOY_OUTCOME_WINDOW_MS} ago is `In progress`; one requested
 * earlier, or with no request time, is `No outcome recorded`.
 */
export function cloudDeployStateLabel(deploy: CloudDeployStatus, now: Date): CloudDeployStateLabel {
  switch (deploy.state) {
    case 'completed':
      return 'Completed';
    case 'refused':
      return 'Refused';
    case 'failed':
      return 'Failed';
    case 'pending': {
      const requestedAt = deploy.requestedAt === undefined ? Number.NaN : Date.parse(deploy.requestedAt);
      return now.getTime() - requestedAt < CLOUD_DEPLOY_OUTCOME_WINDOW_MS ? 'In progress' : 'No outcome recorded';
    }
    default:
      return 'No outcome recorded';
  }
}

/** `2026-12-16T09:41:03.412Z` as `2026-12-16 09:41:03 UTC`. */
export function formatCloudDeployWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return `${date.toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

/** `18 s` under a minute, `2 min 5 s` from a minute on; `undefined` for a deploy without an outcome. */
export function formatCloudDeployDuration(deploy: CloudDeployStatus): string | undefined {
  if (deploy.requestedAt === undefined || deploy.finishedAt === undefined) {
    return undefined;
  }
  const elapsedMs = Date.parse(deploy.finishedAt) - Date.parse(deploy.requestedAt);
  if (!Number.isFinite(elapsedMs)) {
    return undefined;
  }
  const seconds = Math.max(0, Math.round(elapsedMs / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

function paintState(label: CloudDeployStateLabel, paint: CloudDeployPaint): (text: string) => string {
  switch (label) {
    case 'Completed':
      return paint.accent;
    case 'In progress':
      return paint.soft;
    default:
      return paint.error;
  }
}

function changesOf(deploy: CloudDeployStatus): string {
  return renderCloudDeployChanges(deploy.changes ?? EMPTY_CLOUD_DEPLOY_CHANGES);
}

/** The third line of a list block: what the state means for this deploy. */
function listSentence(deploy: CloudDeployStatus, label: CloudDeployStateLabel): string {
  switch (label) {
    case 'Completed':
      return changesOf(deploy);
    case 'Refused':
      return deploy.message ?? deploy.reason ?? 'The platform refused this deploy.';
    case 'Failed':
      return `Failed during ${deploy.stage ?? 'the deploy'}: ${deploy.message ?? 'no message recorded'}`;
    case 'In progress':
      return IN_PROGRESS_SENTENCE;
    default:
      return NO_OUTCOME_SENTENCE;
  }
}

/**
 * `walde cloud deploy list`: the site line, an empty line, then one block of
 * three lines per deploy separated by empty lines — the id; the state word
 * padded to the width of `No outcome recorded` beside the request time and
 * the duration; one sentence that depends on the state.
 */
export function formatCloudDeployList(
  siteLabel: string,
  deploys: readonly CloudDeploySummary[],
  options: CloudDeployFormatOptions,
): string {
  const paint = options.paint ?? PLAIN;
  const lines = [`Site: ${siteLabel}`, ''];
  if (deploys.length === 0) {
    lines.push('No cloud code deploys yet.');
    return lines.join('\n');
  }
  deploys.forEach((deploy, index) => {
    if (index > 0) {
      lines.push('');
    }
    const label = cloudDeployStateLabel(deploy, options.now);
    const duration = formatCloudDeployDuration(deploy);
    const state = paintState(label, paint)(label) + ' '.repeat(STATE_WIDTH - label.length);
    lines.push(deploy.deployId);
    lines.push(`  ${state}   ${formatCloudDeployWhen(deploy.requestedAt)}${duration !== undefined ? `   ${duration}` : ''}`);
    lines.push(`  ${listSentence(deploy, label)}`);
  });
  return lines.join('\n');
}

function field(name: string, value: string): string {
  return `${name.padEnd(FIELD_WIDTH)}${value}`;
}

/**
 * `walde cloud deploy status`: the site line, an empty line, the fields of
 * the deploy, and for a refusal, a failure, a deploy in progress or one with
 * no outcome a sentence after an empty line.
 */
export function formatCloudDeployStatus(
  siteLabel: string,
  deploy: CloudDeployStatus,
  options: CloudDeployFormatOptions,
): string {
  const paint = options.paint ?? PLAIN;
  const label = cloudDeployStateLabel(deploy, options.now);
  const lines = [`Site: ${siteLabel}`, '', field('Deploy', deploy.deployId), field('State', paintState(label, paint)(label))];
  if (deploy.requestedAt !== undefined) {
    lines.push(field('Requested', formatCloudDeployWhen(deploy.requestedAt)));
  }
  if (deploy.finishedAt !== undefined) {
    lines.push(field('Finished', formatCloudDeployWhen(deploy.finishedAt)));
  }
  switch (label) {
    case 'Completed':
      lines.push(field('Changes', changesOf(deploy)));
      break;
    case 'Refused': {
      if (deploy.reason !== undefined) {
        const named = deploy.storeName !== undefined
          ? ` (store: ${deploy.storeName})`
          : deploy.userPoolName !== undefined ? ` (user pool: ${deploy.userPoolName})` : '';
        lines.push(field('Reason', `${deploy.reason}${named}`));
      }
      if (deploy.message !== undefined) {
        lines.push('', deploy.message);
      }
      break;
    }
    case 'Failed':
      if (deploy.stage !== undefined) {
        lines.push(field('Stage', deploy.stage));
      }
      if (deploy.message !== undefined) {
        lines.push('', deploy.message);
      }
      break;
    case 'In progress':
      lines.push('', `The platform is applying this deploy. Read it again in a moment: walde cloud deploy status ${deploy.deployId}`);
      break;
    default:
      lines.push('', NO_OUTCOME_SENTENCE);
  }
  return lines.join('\n');
}

export class CloudDeployPresenterV1 implements ICloudDeployPresenter {
  constructor(private readonly now: () => Date = () => new Date()) {}

  presentList(siteLabel: string, deploys: readonly CloudDeploySummary[]): void {
    console.log(formatCloudDeployList(siteLabel, deploys, { now: this.now(), paint: CliTheme }));
  }

  presentStatus(siteLabel: string, deploy: CloudDeployStatus): void {
    console.log(formatCloudDeployStatus(siteLabel, deploy, { now: this.now(), paint: CliTheme }));
  }
}
