import { UserError } from '@/cli/domain/exceptions';

/** Maximum number of characters of each captured stream to include in the failure message. */
const OUTPUT_TAIL_MAX_CHARS = 4000;

interface CapturedCommandOutput {
  stderr?: string | Buffer;
  stdout?: string | Buffer;
}

function tail(value: string | undefined, maxChars: number): string | undefined {
  if (value === undefined || value.trim().length === 0) {
    return undefined;
  }
  return value.length <= maxChars ? value : value.slice(value.length - maxChars);
}

function decodeStream(value: string | Buffer | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return Buffer.isBuffer(value) ? value.toString('utf8') : value;
}

/**
 * Build the user-facing error for a failed shell command, appending the tail
 * of the command's captured stderr and stdout.
 *
 * `execSync` with `stdio: 'pipe'` throws an Error whose message is only
 * `Command failed: <command>`; the child process's actual output sits in the
 * error's `stderr`/`stdout` buffers and is otherwise discarded. Without the
 * output, a failed deploy shows only "Command failed: npm ci && npm run
 * build" (the gamma deploy failure of 2026-08-29 needed a full local
 * reproduction to recover the real `error TS2307` from the build). Compiler
 * diagnostics must be surfaced in the message so the failure is diagnosable
 * directly from the deploy-task log. Both streams are included because build
 * tools split unpredictably: `vue-tsc` prints type errors to stdout, `npm`
 * prints errors to stderr.
 */
export function commandFailureError(error: unknown, command: string): UserError {
  const captured = (error ?? {}) as CapturedCommandOutput;
  const stderrTail = tail(decodeStream(captured.stderr), OUTPUT_TAIL_MAX_CHARS);
  const stdoutTail = tail(decodeStream(captured.stdout), OUTPUT_TAIL_MAX_CHARS);

  const sections = [`Command failed: ${command}`];
  if (stderrTail !== undefined) {
    sections.push(`--- stderr (last ${OUTPUT_TAIL_MAX_CHARS} chars) ---\n${stderrTail}`);
  }
  if (stdoutTail !== undefined) {
    sections.push(`--- stdout (last ${OUTPUT_TAIL_MAX_CHARS} chars) ---\n${stdoutTail}`);
  }
  return new UserError(sections.join('\n'));
}
