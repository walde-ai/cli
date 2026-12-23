import type {
  ChangeDeployment,
  ProjectChangesPage,
  StageDeployment,
  StageDeploymentCompleted,
  StageDeploymentFailed,
  StageDeploymentsPage,
  StageDeploymentUi,
  UnconfiguredRequiredEntry,
} from '@walde.ai/sdk';

import { renderUnconfiguredRequired } from '@/cli/domain/interactors/render-unconfigured-required';

import type {
  DeployRestorePreview,
  DeployStatusBlock,
  IDeployPresenter,
} from '@/cli/domain/ports/presenters/i-deploy-presenter';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';

import { CliTheme } from './cli-theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The width of the COMMIT column. */
const COMMIT_WIDTH = 10;
/** The width of the MESSAGE column; a longer message is cut with `…`. */
const MESSAGE_WIDTH = 29;
const MESSAGE_MAX = MESSAGE_WIDTH - 2;
/** The width of a stage column of the change table (all but the last). */
const STAGE_CELL_WIDTH = 17;
const STATE_WIDTH = 14;
const REQUESTED_WIDTH = 15;
const DURATION_WIDTH = 12;
const FIELD_WIDTH = 13;
/** The width the `<stage> serves` and `It will serve` labels are padded to. */
const SERVES_WIDTH = 'It will serve '.length;

/** The prompt of the restore confirmation. */
export const DEPLOY_CONFIRM_QUESTION = 'Type the environment name to confirm';

/** Colours a part of a line by its meaning; the identity by default, so the formatters stay plain. */
export interface DeployPaint {
  readonly accent: (text: string) => string;
  readonly error: (text: string) => string;
  readonly soft: (text: string) => string;
}

const PLAIN: DeployPaint = { accent: (text) => text, error: (text) => text, soft: (text) => text };

export interface DeployFormatOptions {
  readonly paint?: DeployPaint;
  /** The time zone the times are printed in; the machine's own by default. */
  readonly timeZone?: string;
}

interface ClockParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: string;
  readonly minute: string;
}

function clockParts(iso: string, timeZone: string | undefined): ClockParts | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    ...(timeZone !== undefined ? { timeZone } : {}),
  }).formatToParts(date);
  const part = (type: string): string => parts.find((candidate) => candidate.type === type)?.value ?? '';
  return { year: Number(part('year')), month: Number(part('month')), day: Number(part('day')), hour: part('hour'), minute: part('minute') };
}

/** `16 Dec 10:32` in the machine's local time: the times of the tables. */
export function formatDeployTableTime(iso: string, timeZone?: string): string {
  const parts = clockParts(iso, timeZone);
  return parts === null ? iso : `${parts.day} ${MONTHS[parts.month - 1]} ${parts.hour}:${parts.minute}`;
}

/** `17 Dec 2026, 11:21` in the machine's local time: the times of `walde deploy status`. */
export function formatDeployStatusTime(iso: string, timeZone?: string): string {
  const parts = clockParts(iso, timeZone);
  return parts === null ? iso : `${parts.day} ${MONTHS[parts.month - 1]} ${parts.year}, ${parts.hour}:${parts.minute}`;
}

/** `48 s` under a minute and `1 min 4 s` from a minute on, as `walde cloud deploy` prints durations. */
export function formatDeployDuration(fromIso: string, toIso: string): string | undefined {
  const elapsedMs = Date.parse(toIso) - Date.parse(fromIso);
  if (!Number.isFinite(elapsedMs)) {
    return undefined;
  }
  const seconds = Math.max(0, Math.round(elapsedMs / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** The 7-character short id of a change. */
export function shortChangeId(changeId: string): string {
  return changeId.slice(0, 7);
}

function cutMessage(title: string): string {
  return title.length > MESSAGE_MAX ? `${title.slice(0, MESSAGE_MAX - 1)}…` : title;
}

/** Pads a cell by its visible text, then paints it. */
function cell(text: string, width: number | null, paint: (text: string) => string = (value) => value): string {
  const padding = width === null ? '' : ' '.repeat(Math.max(1, width - text.length));
  return `${paint(text)}${padding}`;
}

function changeCell(deployment: ChangeDeployment | undefined, options: DeployFormatOptions): { text: string; paint?: (text: string) => string } {
  const paint = options.paint ?? PLAIN;
  if (deployment === undefined) {
    return { text: '—' };
  }
  switch (deployment.state) {
    case 'in-progress':
      return { text: 'in progress' };
    case 'completed': {
      const time = formatDeployTableTime(deployment.deployedAt, options.timeZone);
      return deployment.live ? { text: `${time} *`, paint: paint.accent } : { text: time };
    }
    case 'failed':
      return { text: `${formatDeployTableTime(deployment.requestedAt, options.timeZone)} ✗`, paint: paint.error };
  }
}

function legend(paint: DeployPaint, failedSuffix: string): string {
  return `${paint.soft('* what the environment shows now   ')}${paint.error('✗')}${paint.soft(` failed${failedSuffix}`)}`;
}

/**
 * `walde deploy list`: the project line, an empty line, the table of changes
 * with one column per stage, an empty line, the legend, and on every page
 * but the last the count and the command that lists the older changes.
 */
export function formatDeployChanges(projectName: string, page: ProjectChangesPage, options: DeployFormatOptions = {}): string {
  const paint = options.paint ?? PLAIN;
  const lines = [`Project: ${projectName}`, ''];
  if (page.changes.length === 0) {
    lines.push('No changes recorded yet. The next push to main records them.');
    return lines.join('\n');
  }
  const stageWidth = (stage: string): number => Math.max(STAGE_CELL_WIDTH, stage.length + 3);
  const lastIndex = page.stages.length - 1;
  const header = cell('COMMIT', COMMIT_WIDTH) + cell('MESSAGE', MESSAGE_WIDTH)
    + page.stages.map((stage, index) => cell(stage.toUpperCase(), index === lastIndex ? null : stageWidth(stage))).join('');
  lines.push(header.trimEnd());
  for (const change of page.changes) {
    const row = cell(shortChangeId(change.changeId), COMMIT_WIDTH) + cell(cutMessage(change.title), MESSAGE_WIDTH)
      + page.stages.map((stage, index) => {
        const { text, paint: paintCell } = changeCell(change.deployments[stage], options);
        return cell(text, index === lastIndex ? null : stageWidth(stage), paintCell);
      }).join('');
    lines.push(row);
  }
  lines.push('', legend(paint, ''));
  if (page.nextBefore !== null) {
    lines.push(paint.soft(`${page.changes.length} of ${page.total} commits. Older: walde deploy list --before ${shortChangeId(page.nextBefore)}`));
  }
  return lines.join('\n');
}

function deploymentStateCell(deployment: StageDeployment, liveDeploymentId: string | null, paint: DeployPaint): { text: string; paint?: (text: string) => string } {
  switch (deployment.state) {
    case 'in-progress':
      return { text: 'in progress' };
    case 'completed':
      return deployment.deploymentId === liveDeploymentId ? { text: 'completed *', paint: paint.accent } : { text: 'completed' };
    case 'failed':
      return { text: 'failed ✗', paint: paint.error };
  }
}

/**
 * `walde deploy list --target <stage>`: the project and stage line, the
 * stage's deployments newest first, the legend, and the count with the
 * command that lists the older deployments when there are more.
 */
export function formatDeployStageDeployments(
  projectName: string,
  stageName: string,
  page: StageDeploymentsPage,
  liveDeploymentId: string | null,
  options: DeployFormatOptions = {},
): string {
  const paint = options.paint ?? PLAIN;
  const lines = [`Project: ${projectName} · ${stageName}`, ''];
  if (page.deployments.length === 0) {
    lines.push(`No deployments recorded on ${stageName} yet.`);
    return lines.join('\n');
  }
  lines.push(cell('COMMIT', COMMIT_WIDTH) + cell('MESSAGE', MESSAGE_WIDTH) + cell('STATE', STATE_WIDTH)
    + cell('REQUESTED', REQUESTED_WIDTH) + cell('DURATION', DURATION_WIDTH) + 'TRIGGER');
  for (const deployment of page.deployments) {
    const state = deploymentStateCell(deployment, liveDeploymentId, paint);
    const duration = deployment.state === 'in-progress' ? '' : formatDeployDuration(deployment.requestedAt, deployment.finishedAt) ?? '';
    lines.push(cell(shortChangeId(deployment.changeId), COMMIT_WIDTH) + cell(cutMessage(deployment.title), MESSAGE_WIDTH)
      + cell(state.text, STATE_WIDTH, state.paint) + cell(formatDeployTableTime(deployment.requestedAt, options.timeZone), REQUESTED_WIDTH)
      + cell(duration, DURATION_WIDTH) + deployment.trigger);
  }
  lines.push('', legend(paint, `: walde deploy status <commit> --target ${stageName}`));
  const count = `${page.deployments.length} deployment${page.deployments.length === 1 ? '' : 's'}.`;
  lines.push(paint.soft(page.nextBefore === null
    ? count
    : `${count} Older: walde deploy list --target ${stageName} --before ${page.nextBefore}`));
  return lines.join('\n');
}

/**
 * The preview of `walde deploy restore`: what the stage serves, what it will
 * serve, how many changes leave it, and that the branch does not move.
 */
export function formatDeployRestorePreview(preview: DeployRestorePreview): string {
  const width = Math.max(SERVES_WIDTH, `${preview.stageName} serves `.length);
  const served = preview.live === null
    ? 'nothing recorded yet'
    : `${shortChangeId(preview.live.changeId)} ${preview.live.title}`;
  const lines = [
    `${preview.stageName} serves`.padEnd(width) + served,
    'It will serve'.padEnd(width) + `${shortChangeId(preview.target.changeId)} ${preview.target.title}`,
  ];
  if (preview.leaving !== null) {
    const leaving = preview.leaving === 'more-than-250'
      ? `More than 250 commits leave ${preview.stageName}.`
      : `${preview.leaving} commit${preview.leaving === 1 ? ' leaves' : 's leave'} ${preview.stageName}.`;
    lines.push(`${leaving} Store data and environment values stay as they are.`);
  }
  lines.push(`Branch ${preview.stageName} does not move: the next push to main resets it and deploys it again.`);
  return lines.join('\n');
}

function uiLabel(ui: StageDeploymentUi): string {
  return ui === 'not-published' ? 'not published' : ui;
}

function field(name: string, value: string): string {
  return `${name.padEnd(FIELD_WIDTH)}${value}`;
}

/** The `walde env set` suffix that targets the deployment's site whatever the workspace. */
function siteHint(siteId: string): string {
  return ` --site-id ${siteId}`;
}

/** The lines of one deployment in `walde deploy status`. */
export function formatDeployStatusLines(
  deployment: StageDeployment,
  cloudCode: string | null,
  options: DeployFormatOptions = {},
  unconfiguredRequired: readonly UnconfiguredRequiredEntry[] = [],
): string[] {
  const lines = [field('Commit', `${shortChangeId(deployment.changeId)} ${deployment.title}`.trimEnd())];
  switch (deployment.state) {
    case 'in-progress':
      lines.push(field('In progress', `since ${formatDeployStatusTime(deployment.requestedAt, options.timeZone)} · ${deployment.trigger}`));
      break;
    case 'completed': {
      const duration = formatDeployDuration(deployment.requestedAt, deployment.finishedAt);
      lines.push(field('Deployed', [formatDeployStatusTime(deployment.finishedAt, options.timeZone), duration, deployment.trigger].filter((part) => part !== undefined).join(' · ')));
      lines.push(field('UI', uiLabel(deployment.ui)));
      lines.push(field('Cloud code', cloudCode ?? 'none'));
      const warning = renderUnconfiguredRequired(unconfiguredRequired, siteHint(deployment.siteId));
      if (warning.length > 0) {
        const [first, ...rest] = warning.split('\n');
        lines.push(field('Config', first), ...rest.map((line) => `${' '.repeat(FIELD_WIDTH)}${line}`));
      }
      break;
    }
    case 'failed': {
      const duration = formatDeployDuration(deployment.requestedAt, deployment.finishedAt);
      lines.push(field('Failed', [formatDeployStatusTime(deployment.finishedAt, options.timeZone), duration, deployment.trigger].filter((part) => part !== undefined).join(' · ')));
      lines.push(field('Reason', `${deployment.reason}: ${deployment.message}`));
      break;
    }
  }
  return lines;
}

/**
 * `walde deploy status`: one block per deployment read, each opened by its
 * stage name when the command names no `--target`, and `Nothing recorded
 * yet` for a stage with nothing to show.
 */
export function formatDeployStatus(blocks: readonly DeployStatusBlock[], options: DeployFormatOptions = {}): string {
  const lines: string[] = [];
  blocks.forEach((block, index) => {
    if (index > 0) {
      lines.push('');
    }
    if (block.heading !== null) {
      lines.push(block.heading);
    }
    if (block.deployment === null) {
      lines.push('Nothing recorded yet');
    } else {
      lines.push(...formatDeployStatusLines(block.deployment, block.cloudCode, options, block.unconfiguredRequired));
    }
  });
  return lines.join('\n');
}

export class DeployPresenterV1 implements IDeployPresenter {
  constructor(
    private readonly prompt: IPromptComponent,
    private readonly write: (text: string) => void = (text) => { process.stdout.write(text); },
  ) {}

  presentChanges(projectName: string, page: ProjectChangesPage): void {
    this.line(formatDeployChanges(projectName, page, { paint: CliTheme }));
  }

  presentStageDeployments(projectName: string, stageName: string, page: StageDeploymentsPage, liveDeploymentId: string | null): void {
    this.line(formatDeployStageDeployments(projectName, stageName, page, liveDeploymentId, { paint: CliTheme }));
  }

  presentJson(payload: unknown): void {
    this.line(JSON.stringify(payload, null, 2));
  }

  presentRestorePreview(preview: DeployRestorePreview): void {
    this.line(formatDeployRestorePreview(preview));
  }

  async askStageName(): Promise<string> {
    return await this.prompt.text(DEPLOY_CONFIRM_QUESTION, { skipFlag: '--yes' });
  }

  presentDeploying(changeId: string, stageName: string): void {
    this.write(`Deploying ${shortChangeId(changeId)} to ${stageName}… `);
  }

  presentDeployCompleted(deployment: StageDeploymentCompleted, unconfiguredRequired: readonly UnconfiguredRequiredEntry[] = []): void {
    const duration = formatDeployDuration(deployment.requestedAt, deployment.finishedAt);
    this.line(`${CliTheme.accent('completed')}${duration !== undefined ? ` in ${duration}` : ''}`);
    const warning = renderUnconfiguredRequired(unconfiguredRequired, siteHint(deployment.siteId));
    if (warning.length > 0) {
      this.line(warning.split('\n').map((line) => `  ${line}`).join('\n'));
    }
  }

  presentDeployFailed(stageName: string, deploymentId: string, deployment: StageDeploymentFailed | null, message: string): void {
    const duration = deployment === null ? undefined : formatDeployDuration(deployment.requestedAt, deployment.finishedAt);
    this.line(`${CliTheme.error('failed')}${duration !== undefined ? ` after ${duration}` : ''}`);
    this.line(`  ${deployment === null ? message : `${deployment.reason}: ${deployment.message}`}`);
    this.line(`  Read it again with: walde deploy status ${deploymentId} --target ${stageName}`);
    process.exitCode = 1;
  }

  presentDeployRefused(message: string): void {
    this.line(CliTheme.error('refused'));
    this.line(`  ${message}`);
    process.exitCode = 1;
  }

  presentDeployUnknown(message: string): void {
    this.line(CliTheme.error('unknown'));
    this.line(`  ${message}`);
    process.exitCode = 1;
  }

  presentStatus(blocks: readonly DeployStatusBlock[]): void {
    this.line(formatDeployStatus(blocks, { paint: CliTheme }));
  }

  presentError(error: Error): void {
    console.error(CliTheme.error(`Error: ${error.message}`));
    process.exitCode = 1;
  }

  private line(text: string): void {
    this.write(`${text}\n`);
  }
}
