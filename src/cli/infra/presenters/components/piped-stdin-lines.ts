/**
 * The source of the lines a prompt reads when stdin is not a terminal.
 */
export interface IPipedLines {
  /** The next line of stdin without its line ending, or `undefined` once stdin has ended. */
  nextLine(): Promise<string | undefined>;
}

/**
 * Reads the lines piped to the process, one per prompt, across prompts.
 *
 * inquirer opens a readline per prompt and crashes with `ERR_USE_AFTER_CLOSE`
 * when stdin is closed or ends before the answer. This reader keeps one
 * buffer for the whole process, so piped answers (`printf 'a\nb\n' | walde
 * ...`) reach the prompts in order, and an ended stdin is reported as
 * `undefined` for the caller to turn into a clear error. stdin is paused
 * between reads so it never keeps the process alive.
 */
export class PipedStdinLines implements IPipedLines {
  private buffer = '';
  private ended = false;
  private listening = false;
  private wake: (() => void) | undefined;

  constructor(private readonly stdin: NodeJS.ReadStream = process.stdin) {}

  public async nextLine(): Promise<string | undefined> {
    this.listen();
    for (;;) {
      const newline = this.buffer.indexOf('\n');
      if (newline >= 0) {
        const line = this.buffer.slice(0, newline).replace(/\r$/, '');
        this.buffer = this.buffer.slice(newline + 1);
        this.stdin.pause();
        return line;
      }
      if (this.ended) {
        if (this.buffer.length === 0) {
          return undefined;
        }
        const line = this.buffer;
        this.buffer = '';
        return line;
      }
      await new Promise<void>((resolve) => {
        this.wake = resolve;
        this.stdin.resume();
      });
    }
  }

  private listen(): void {
    if (this.listening) {
      return;
    }
    this.listening = true;
    // Another reader (such as --password-stdin) may have consumed stdin already.
    if (this.stdin.readableEnded) {
      this.ended = true;
      return;
    }
    this.stdin.setEncoding('utf8');
    const notify = (): void => {
      const wake = this.wake;
      this.wake = undefined;
      wake?.();
    };
    this.stdin.on('data', (chunk: string) => {
      this.buffer += chunk;
      notify();
    });
    const end = (): void => {
      this.ended = true;
      notify();
    };
    this.stdin.on('end', end);
    this.stdin.on('close', end);
    this.stdin.on('error', end);
  }
}

let shared: PipedStdinLines | undefined;

/** The process-wide reader of process.stdin: every prompt shares one buffer. */
export function sharedPipedStdinLines(): PipedStdinLines {
  shared ??= new PipedStdinLines();
  return shared;
}
