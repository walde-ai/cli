import type { CloudSharedLambda } from '@walde.ai/sdk';

/**
 * The shared Lambdas a push prints after its trigger summary, one row each in
 * the order the push result carries them: the runtime, its kind, the tasks it
 * runs and what the code of every one of them can reach. Nothing when the
 * project declares no shared runtime.
 *
 * ```text
 * Shared Lambdas (2):
 *   lookups  pooled   get-country, get-rate   store countries: read; secret RATES_TOKEN
 *   orders   grouped  get-order, list-orders  store orders: read
 * ```
 */
export function renderSharedLambdas(lambdas: readonly CloudSharedLambda[]): string {
  if (lambdas.length === 0) {
    return '';
  }
  const rows = lambdas.map((lambda) => {
    const access = [...lambda.permissions, ...lambda.secrets.map((secret) => `secret ${secret}`)];
    return [lambda.runtime, lambda.kind, lambda.tasks.join(', '), access.length > 0 ? access.join('; ') : 'no permissions or secrets'];
  });
  const widths = [0, 1, 2].map((column) => Math.max(...rows.map((row) => row[column].length)));
  return [
    `Shared Lambdas (${lambdas.length}):`,
    ...rows.map((row) => `  ${row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join('  ')}`),
  ].join('\n');
}
