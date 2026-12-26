import type { StartedExecution } from '@walde.ai/sdk';

import { printableText } from '@/cli/domain/utils/terminal-text';

import { CliTheme } from './cli-theme';

/** The run that a start began and its case, for every command that starts one. */
export function renderStartedExecution({ workflow, started }: { workflow: string; started: StartedExecution }): string {
  const { executionId, repeated, case: opened } = started;
  return [
    CliTheme.accent(`✓ ${repeated ? 'Already started' : 'Started'} ${printableText(workflow)}`),
    `  ${CliTheme.soft('Case:')} ${CliTheme.body(`#${opened.reference} (${printableText(opened.id)})`)}`,
    `  ${CliTheme.soft('Run:')}  ${CliTheme.body(printableText(executionId))}`,
  ].join('\n');
}
