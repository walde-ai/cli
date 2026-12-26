import type { UndeclaredEnvironmentRead } from '@walde.ai/sdk';

/** How many reads the warning prints before it counts the rest. */
const MAX_READS_SHOWN = 20;

/**
 * The warning the push prints, before its deploy is triggered, for tasks that
 * read configuration they do not declare: one row per read, then what the
 * developer does about it and which tasks keep the whole site's configuration
 * meanwhile. A step of a workflow never receives it, so the tasks that a
 * workflow runs are named again. The rows keep the order of the findings, by
 * task, file and line. A job and a task that shares a Lambda never keep the
 * whole site's configuration, so the reads of each are a block of their own
 * with another ending. Nothing when there are none.
 *
 * ```text
 * 2 reads of configuration that the reading task does not declare:
 *     get-plan    secret  EODHD_API_TOKEN  dev/cloud/src/lib/rates.ts:14
 *     sync-rates  secret  (computed name)  dev/cloud/src/lib/config.ts:8
 *   Declare each entry in the task's environment member and read it with this.env.<NAME>.
 *   Until you do, these tasks keep receiving every variable and secret of the site: get-plan, sync-rates.
 *   A later Walde release stops that, and these reads will then find no value.
 *   As a step of a workflow, these tasks receive only what they declare, so their reads find no value there once this push is deployed: sync-rates.
 * ```
 */
export function renderUndeclaredReads(reads: readonly UndeclaredEnvironmentRead[]): string {
  const dedicated = reads.filter((read) => !read.sharedRuntime && !read.runsAsJob);
  const jobs = reads.filter((read) => read.runsAsJob);
  const shared = reads.filter((read) => read.sharedRuntime);
  const taskNames = namesOf(dedicated);
  const stepNames = namesOf(dedicated.filter((read) => read.runByWorkflow));
  return [
    ...renderBlock(dedicated, 'the reading task does not declare', [
      `  Until you do, these tasks keep receiving every variable and secret of the site: ${taskNames}.`,
      '  A later Walde release stops that, and these reads will then find no value.',
      ...(stepNames === ''
        ? []
        : [`  As a step of a workflow, these tasks receive only what they declare, so their reads find no value there once this push is deployed: ${stepNames}.`]),
    ]),
    ...renderBlock(jobs, 'the reading job does not declare', [
      '  The container of a job receives only what the job declares, whatever starts it, so these reads find no value once this push is deployed.',
    ]),
    ...renderBlock(shared, 'a task in a shared Lambda does not declare', [
      '  These reads find no value once this push is deployed, unless another task of the same Lambda declares the entry.',
    ]),
  ].join('\n');
}

/** The tasks of the reads, each once. */
function namesOf(reads: readonly UndeclaredEnvironmentRead[]): string {
  return [...new Set(reads.map((read) => read.taskName))].join(', ');
}

function renderBlock(reads: readonly UndeclaredEnvironmentRead[], subject: string, ending: readonly string[]): string[] {
  if (reads.length === 0) {
    return [];
  }
  const rows = reads.slice(0, MAX_READS_SHOWN).map((read) => [
    read.taskName,
    read.kind,
    read.computed ? '(computed name)' : read.name,
    `${read.filePath}:${read.line}`,
  ]);
  const widths = [0, 1, 2].map((column) => Math.max(...rows.map((row) => row[column].length)));
  const rest = reads.length - rows.length;
  return [
    `${reads.length} ${reads.length === 1 ? 'read' : 'reads'} of configuration that ${subject}:`,
    ...rows.map((row) => `    ${row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join('  ')}`),
    ...(rest > 0 ? [`    and ${rest} more`] : []),
    "  Declare each entry in the task's environment member and read it with this.env.<NAME>.",
    ...ending,
  ];
}
