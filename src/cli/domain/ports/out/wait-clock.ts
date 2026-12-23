/**
 * The clock a command waits on while it polls: the current time and a
 * pause. Injected so a test advances time instead of waiting for it.
 */
export interface IWaitClock {
  /** Milliseconds since the epoch. */
  now(): number;
  /** Resolves after `ms` milliseconds. */
  sleep(ms: number): Promise<void>;
}
