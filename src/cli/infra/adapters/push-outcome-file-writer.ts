import { writeFile } from 'fs/promises';

import type { IPushOutcomeWriter, PushOutcome } from '@/cli/domain/ports/out/push-outcome-writer';

/** The environment variable naming the file `walde push` writes its outcome to. */
export const PUSH_OUTCOME_FILE_ENV = 'WALDE_PUSH_OUTCOME_FILE';

/**
 * Writes the outcome of a `walde push` as one JSON object to the file the
 * deploy container names in `WALDE_PUSH_OUTCOME_FILE`, so its outcome line
 * can say which step failed and whether the UI was published.
 */
export class PushOutcomeFileWriter implements IPushOutcomeWriter {
  constructor(private readonly filePath: string) {}

  async write(outcome: PushOutcome): Promise<void> {
    await writeFile(this.filePath, `${JSON.stringify(outcome)}\n`, 'utf8');
  }

  /** The writer for `WALDE_PUSH_OUTCOME_FILE`, or `null` when the variable is not set. */
  static fromEnvironment(env: NodeJS.ProcessEnv): PushOutcomeFileWriter | null {
    const filePath = env[PUSH_OUTCOME_FILE_ENV];
    return filePath === undefined || filePath === '' ? null : new PushOutcomeFileWriter(filePath);
  }
}
