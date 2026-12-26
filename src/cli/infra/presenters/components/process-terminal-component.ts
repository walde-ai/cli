import type { ITerminalComponent } from '@/cli/domain/ports/presenters/components/i-terminal-component';

/** A terminal that says it is narrower than this is one that does not know its size. */
const FEWEST_COLUMNS = 20;

/** The process that the terminal belongs to, as much of it as printing needs. */
export type TerminalProcess = Pick<NodeJS.Process, 'exit'> & {
  readonly stdout: Pick<NodeJS.WriteStream, 'columns' | 'isTTY' | 'on' | 'write'>;
  readonly stderr: Pick<NodeJS.WriteStream, 'write'>;
  exitCode?: number | string | null;
};

/**
 * Standard output and standard error. A program that reads the output can
 * close it early, as `head` does. That is no failure: the command ends then,
 * with the exit code 0.
 */
export class ProcessTerminalComponent implements ITerminalComponent {
  private watched = false;

  constructor(private readonly target: TerminalProcess = process) {}

  get columns(): number | null {
    const { isTTY, columns } = this.target.stdout;
    return isTTY && columns >= FEWEST_COLUMNS ? columns : null;
  }

  print(line: string): void {
    this.watchForReader();
    this.target.stdout.write(`${line}\n`);
  }

  printAside(line: string): void {
    this.target.stderr.write(`${line}\n`);
  }

  fail(): void {
    this.target.exitCode = 1;
  }

  /** Listens from the first line on, so commands that print by other means keep their behaviour. */
  private watchForReader(): void {
    if (this.watched) {
      return;
    }
    this.watched = true;
    this.target.stdout.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') {
        throw error;
      }
      this.target.exit(0);
    });
  }
}
