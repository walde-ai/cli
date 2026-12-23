import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';

/** The machine's clock and `setTimeout`. */
export class SystemWaitClock implements IWaitClock {
  now(): number {
    return Date.now();
  }

  async sleep(ms: number): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  }
}
