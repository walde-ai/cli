import type { StartedExecution } from '@walde.ai/sdk';

import type { IWorkflowPresenter } from '@/cli/domain/ports/presenters/i-workflow-presenter';
import { printableText } from '@/cli/domain/utils/terminal-text';
import { formatFullTime } from '@/cli/domain/utils/terminal-time';
import { CliTheme } from './cli-theme';
import { renderStartedExecution } from './render-started-execution';

export class WorkflowPresenterV1 implements IWorkflowPresenter {
  public presentStarted({ workflow, started, json }: { workflow: string; started: StartedExecution; json: boolean }): void {
    console.log(json ? JSON.stringify(started, null, 2) : renderStartedExecution({ workflow, started }));
  }

  public presentSkipped({ name, skippedTo, step }: { name: string; skippedTo: string; step: string }): void {
    console.log([CliTheme.accent(`✓ Skipped to ${formatFullTime(skippedTo)} on case ${name}`), `  ${CliTheme.body(`${printableText(step)} has ended its wait.`)}`].join('\n'));
  }

  public presentAnswered({ name, step, person }: { name: string; step: string; person: string }): void {
    console.log(CliTheme.accent(`✓ Answered ${printableText(step)} on case ${name} as ${printableText(person)}`));
  }

  public presentError(message: string): void {
    console.error(CliTheme.error(`✗ ${message}`));
    process.exitCode = 1;
  }
}
