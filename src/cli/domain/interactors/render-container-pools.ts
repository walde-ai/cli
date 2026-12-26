import type { CloudContainerPoolGroup } from '@walde.ai/sdk';

/**
 * The container pools a push prints after its shared Lambdas, one row for
 * each group in the order the push result carries them: the pool, the size,
 * the tasks that share its containers, its limits, and what the code of every
 * one of them can reach. Nothing when the project declares no pool.
 *
 * ```text
 * Container pools (2):
 *   shared  m1.medium  draft-reply, sort-message  20 runs of 204 MB, up to 5 containers  store messages: read
 *   shared  m1.medium  sync-crm                   20 runs of 204 MB, up to 5 containers  store messages: read; secret CRM_TOKEN
 * ```
 */
export function renderContainerPools(groups: readonly CloudContainerPoolGroup[]): string {
  if (groups.length === 0) {
    return '';
  }
  const rows = groups.map((group) => {
    const access = [...group.permissions, ...group.secrets.map((secret) => `secret ${secret}`)];
    const runs = `${group.runsPerContainer} ${group.runsPerContainer === 1 ? 'run' : 'runs'} of ${group.memoryPerRunMb} MB`;
    const containers = `up to ${group.maxContainers} ${group.maxContainers === 1 ? 'container' : 'containers'}`;
    return [group.pool, group.size, group.tasks.join(', '), `${runs}, ${containers}`, access.length > 0 ? access.join('; ') : 'no permissions or secrets'];
  });
  const widths = [0, 1, 2, 3].map((column) => Math.max(...rows.map((row) => row[column].length)));
  return [
    `Container pools (${groups.length}):`,
    ...rows.map((row) => `  ${row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join('  ')}`),
  ].join('\n');
}
