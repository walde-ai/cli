import type { WaldeCase } from '@walde.ai/sdk';

type RunState = WaldeCase['latestExecution']['state'];

const ACTIVE: ReadonlySet<RunState> = new Set<RunState>(['pending', 'running', 'waiting', 'paused']);

/** Whether the latest run of a case goes on or can go on. */
export function hasActiveRun({ latestExecution }: Pick<WaldeCase, 'latestExecution'>): boolean {
  return ACTIVE.has(latestExecution.state);
}
