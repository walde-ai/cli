import type { SiteTaskError } from '@walde.ai/sdk';

import type { ICloudErrorPresenter } from '@/cli/domain/ports/presenters/i-cloud-error-presenter';
import { CliTheme } from './cli-theme';

/** `2026-12-16T11:59:59.000Z` as `2026-12-16 11:59:59 UTC`. */
export function formatErrorInstant(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(iso);
  return match ? `${match[1]} ${match[2]} UTC` : iso;
}

function row(label: string, value: string): string {
  return `  ${CliTheme.soft(`${label}:`.padEnd(10))}${CliTheme.body(value)}`;
}

export class CloudErrorPresenterV1 implements ICloudErrorPresenter {
  public presentTaskError(error: SiteTaskError, options: { json: boolean }): void {
    if (options.json) {
      console.log(JSON.stringify(error, null, 2));
      return;
    }

    const failed = error.outcome === 'failed';
    const lines: string[] = [
      CliTheme.accent(`✓ Error ${error.errorId} on site ${error.siteId}`),
      '',
      row('When', formatErrorInstant(error.occurredAt)),
      row('Task', `${error.taskName} (${error.taskKind})`),
      row('Outcome', failed ? 'Task failed' : 'Task misconfigured'),
    ];
    if (!failed && error.reason !== '') {
      lines.push(row('Reason', error.reason));
    }
    const message = error.errorName !== '' ? `${error.errorName}: ${error.errorMessage}` : error.errorMessage;
    lines.push(row('Error', message));
    if (error.errorStack !== '') {
      lines.push('');
      for (const stackLine of error.errorStack.split('\n')) {
        lines.push(`    ${CliTheme.soft(stackLine)}`);
      }
    }
    if (failed) {
      lines.push('');
      lines.push(row('Duration', `${error.durationMs} ms`));
    }
    console.log(lines.join('\n'));
  }

  public presentNotFound(input: { siteId: string; errorId: string; lookbackDays: number }): void {
    console.error(
      CliTheme.error(
        `✗ No task failure of site ${input.siteId} carries error id ${input.errorId} in the last ${input.lookbackDays} days.`,
      ),
    );
    console.error(
      CliTheme.soft(
        "  A failure's log line takes a few seconds to become searchable. Retry shortly after the failure; if the id still is not found, send it to Walde support.",
      ),
    );
    process.exitCode = 1;
  }

  public presentError(message: string): void {
    console.error(CliTheme.error(`✗ Error: ${message}`));
    process.exitCode = 1;
  }
}
