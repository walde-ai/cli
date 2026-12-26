import type { CloudDeployTriggerSummaryRow, CloudDeployWorkflowTriggerSummaryRow } from '@walde.ai/sdk';

/** A title with the count of the rows, and one line per row whose cells begin in the same column. Nothing without rows. */
function renderTable(title: string, rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) {
    return '';
  }
  const widths = rows[0].map((_cell, column) => Math.max(...rows.map((row) => row[column].length)));
  const lines = rows.map((row) => `  ${row.map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widths[column]))).join('  ')}`);
  return [`${title} (${rows.length}):`, ...lines].join('\n');
}

/**
 * The trigger summary a push prints after its auth summaries, one row per
 * trigger in the order the push result carries them (task name, then trigger
 * id): the task, the trigger id, its kind and what it does, as
 * `WaldeSchedule.describe()` answers it. When at least one task runs in a
 * container, a column before the last says where each task runs. Nothing when the project
 * declares no trigger.
 *
 * ```text
 * Triggers (2):
 *   daily-lead-digest  nightly  schedule  every day at 08:00 Europe/Rome
 *   sync-crm           poll     schedule  every 15 minutes
 * ```
 */
export function renderTriggerSummary(rows: readonly CloudDeployTriggerSummaryRow[]): string {
  const showsRunsIn = rows.some((row) => row.runsIn !== 'lambda');
  return renderTable('Triggers', rows.map((row) => [row.taskName, row.triggerId, row.kind, ...(showsRunsIn ? [row.runsIn] : []), row.description]));
}

/**
 * The same for the triggers of the workflows, which a push prints after
 * those of the tasks.
 *
 * ```text
 * Workflow triggers (1):
 *   handle-customer-request  received  event  request.received
 * ```
 */
export function renderWorkflowTriggerSummary(rows: readonly CloudDeployWorkflowTriggerSummaryRow[]): string {
  return renderTable('Workflow triggers', rows.map((row) => [row.workflowName, row.triggerId, row.kind, row.description]));
}
