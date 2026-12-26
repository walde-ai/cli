import type { BlockedExecution, ReleasedExecution, SiteVersion, SiteVersionRef } from '@walde.ai/sdk';

import type { CaseFailure } from '@/cli/domain/entities/case/case-failure';
import { nameOfReference } from '@/cli/domain/entities/case/parse-case-argument';
import { nameOfVersion } from '@/cli/domain/entities/cloud-version/version-argument';
import type { ICloudVersionPresenter, ReleaseCount } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';
import { wrapLine } from '@/cli/domain/utils/terminal-lines';
import { cutText, printableJson, printableText } from '@/cli/domain/utils/terminal-text';
import { formatTableTime } from '@/cli/domain/utils/terminal-time';

import type { CasePresenterDependencies } from './case-presenter-v1';
import { tableLines } from './case-table';
import { CliTheme } from './cli-theme';

const REASON_CHARACTERS = 40;
const ABSENT = '—';
const INDENT = '  ';

type Paint = (text: string) => string;

const PLAIN: Paint = (text) => text;

/** The output of `walde cloud version`. Everything leaves through `presentJson`, `line`, `unbroken`, `aside` and the question, which make a text safe to print. */
export class CloudVersionPresenterV1 implements ICloudVersionPresenter {
  constructor(private readonly dependencies: CasePresenterDependencies) {}

  presentJson(value: unknown): void {
    this.dependencies.terminal.print(printableJson(value, 'lines'));
  }

  presentVersions(versions: readonly SiteVersion[]): void {
    if (versions.length === 0) {
      this.line('No versions found.');
      return;
    }
    this.table(['VERSION', 'STATE', 'PUBLISHED', 'BLOCKED'], versions.map((version) => [
      nameOfVersion(version),
      version.state,
      version.publishedAt === null ? ABSENT : this.time(version.publishedAt),
      version.block === null ? ABSENT : cutText(printableText(version.block.reason ?? 'yes'), REASON_CHARACTERS),
    ]));
  }

  presentBlocked({ blocked, runsCommand }: { readonly blocked: SiteVersion; readonly runsCommand: string }): void {
    const name = nameOfVersion(blocked);
    this.line(`✓ Blocked ${name}`, CliTheme.accent);
    this.line(`${INDENT}No workflow step starts on it from now on. Steps already started run to their end.`);
    this.unbroken(`${INDENT}Runs that reach it are paused: ${runsCommand}`);
    if (blocked.state === 'current') {
      const others = blocked.kind === 'task' ? 'If the task has an API, schedules or events, they keep running it. ' : '';
      this.line(`${INDENT}${name} is the current version. ${others}Push a fix to replace it.`);
    }
  }

  presentUnblocked({ unblocked, resumeCommand }: { readonly unblocked: SiteVersionRef; readonly resumeCommand: string }): void {
    this.line(`✓ Unblocked ${nameOfVersion(unblocked)}`, CliTheme.accent);
    this.unbroken(`${INDENT}Runs it paused stay paused. Continue them: ${resumeCommand}`);
  }

  presentPausedRuns({ version, runs }: { readonly version: SiteVersionRef; readonly runs: readonly BlockedExecution[] }): void {
    if (runs.length === 0) {
      this.noRuns(version);
      return;
    }
    this.table(['CASE', 'WORKFLOW', 'VERSION', 'STEP', 'PAUSED'], runs.map(({ case: { reference }, workflow, workflowVersion, step, pausedAt }) => [
      nameOfReference(reference), workflow, String(workflowVersion), step, this.time(pausedAt),
    ]));
  }

  /** No is the answer of somebody who only presses enter. */
  async requestMoveConfirmation(version: SiteVersionRef): Promise<boolean> {
    const name = nameOfVersion(version);
    const question = `Move the runs paused by ${name} to the current version of their workflow and continue them? A step that already failed on ${name} starts again as new, so what its earlier attempts did can happen twice.`;
    return this.dependencies.prompt.confirm(printableText(question), false, { skipFlag: '--confirm' });
  }

  presentNoRunMoved(): void {
    this.line('No run was moved.');
  }

  presentReleasedRun({ released, moveCommand }: { readonly released: ReleasedExecution; readonly moveCommand: string }): void {
    const { case: { reference }, workflow, workflowVersion, outcome, code, message } = released;
    const name = nameOfReference(reference);
    switch (outcome) {
      case 'moved':
        this.line(`✓ ${name} moved to ${workflow}@${workflowVersion} and continued`, CliTheme.accent);
        return;
      case 'resumed':
        this.line(`✓ ${name} continued`, CliTheme.accent);
        return;
      case 'held': {
        const why = message === null ? '.' : `: ${message}`;
        const text = `! ${name} stays paused${why}`;
        if (code === 'inside-list') {
          this.unbroken(`${text} Move it with ${moveCommand}.`);
        } else {
          this.line(text);
        }
      }
    }
  }

  presentReleaseCount({ version, continued, held }: ReleaseCount & { readonly version: SiteVersionRef }): void {
    if (continued + held === 0) {
      this.noRuns(version);
      return;
    }
    const paused = held === 0 ? '' : `, ${held} ${held === 1 ? 'stays' : 'stay'} paused`;
    this.line(`${continued} ${continued === 1 ? 'run' : 'runs'} continued${paused}.`);
    if (held > 0) {
      this.dependencies.terminal.fail();
    }
  }

  presentFailure({ message, hint }: CaseFailure): void {
    this.aside(`✗ ${message}`, CliTheme.error);
    if (hint !== null) {
      this.aside(`${INDENT}${hint}`, PLAIN);
    }
    this.dependencies.terminal.fail();
  }

  private noRuns(version: SiteVersionRef): void {
    this.line(`No runs are paused by ${nameOfVersion(version)}.`);
  }

  private time(iso: string): string {
    return formatTableTime(iso, this.dependencies.timeZone);
  }

  private table(head: readonly string[], rows: readonly (readonly string[])[]): void {
    tableLines(head, rows).forEach((row, index) => this.line(row, index === 0 ? CliTheme.accent : PLAIN));
  }

  private line(text: string, paint: Paint = PLAIN): void {
    const { terminal } = this.dependencies;
    wrapLine(printableText(text), { indent: INDENT, width: terminal.columns }).forEach((line) => terminal.print(paint(line)));
  }

  /** Holds a command to copy, which must stay in one line however long it is. */
  private unbroken(text: string): void {
    this.dependencies.terminal.print(printableText(text));
  }

  private aside(text: string, paint: Paint): void {
    const { terminal } = this.dependencies;
    wrapLine(printableText(text), { indent: INDENT, width: terminal.columns }).forEach((line) => terminal.printAside(paint(line)));
  }
}
