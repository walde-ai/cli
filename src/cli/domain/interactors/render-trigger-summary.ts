import type { CloudDeployTriggerSummaryRow } from '@walde.ai/sdk';

/**
 * The trigger summary a push prints after its auth summaries, one row per
 * trigger in the order the push result carries them (task name, then trigger
 * id): the task, the trigger id, its kind and what it does, as
 * `WaldeSchedule.describe()` answers it. Nothing when the project declares
 * no trigger.
 *
 * ```text
 * Triggers (2):
 *   daily-lead-digest  nightly  schedule  every day at 08:00 Europe/Rome
 *   sync-crm           poll     schedule  every 15 minutes
 * ```
 */
export function renderTriggerSummary(rows: readonly CloudDeployTriggerSummaryRow[]): string {
  if (rows.length === 0) {
    return '';
  }
  const taskWidth = Math.max(...rows.map((row) => row.taskName.length));
  const idWidth = Math.max(...rows.map((row) => row.triggerId.length));
  const kindWidth = Math.max(...rows.map((row) => row.kind.length));
  const lines = rows.map(
    (row) => `  ${row.taskName.padEnd(taskWidth)}  ${row.triggerId.padEnd(idWidth)}  ${row.kind.padEnd(kindWidth)}  ${row.description}`,
  );
  return [`Triggers (${rows.length}):`, ...lines].join('\n');
}
