/** Where a command prints. */
export interface ITerminalComponent {
  /** The columns of the terminal, or null when the output goes to a file or to another program. */
  readonly columns: number | null;
  /** Prints a line of the result. */
  print(line: string): void;
  /** Prints a line that is no part of the result. */
  printAside(line: string): void;
  /** Makes the command end with the exit code 1, once everything is printed. */
  fail(): void;
}
