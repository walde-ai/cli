import inquirer from 'inquirer';
import {
  AnswerOptions,
  ConfirmOptions,
  IPromptComponent,
} from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { CancellationError, UserError } from '@/cli/domain/exceptions';
import { CliTheme } from '../cli-theme';
import { IPipedLines, sharedPipedStdinLines } from './piped-stdin-lines';

/**
 * Default prompt component: inquirer and raw terminal input on a terminal,
 * and piped lines read in order when stdin is not a terminal.
 *
 * Without a terminal, a prompt reads its answer from the next piped line and
 * fails with a `UserError` (exit 1) naming the flag that supplies the value
 * once stdin has no more lines, instead of crashing inside readline. A choice
 * list and a confirmation that a flag skips never read piped input.
 */
export class DefaultPromptComponent implements IPromptComponent {
  constructor(
    private readonly stdinIsTerminal: () => boolean = () => process.stdin.isTTY === true,
    private readonly pipedLines: () => IPipedLines = sharedPipedStdinLines,
  ) {}

  public async text(message: string, options?: AnswerOptions): Promise<string> {
    if (options?.skipFlag !== undefined && !this.stdinIsTerminal()) {
      throw this.skippableNoTerminalError(message, options.skipFlag);
    }
    if (!this.stdinIsTerminal()) {
      return this.readPipedAnswer(message, options);
    }
    const { value } = await inquirer.prompt<{ value: string }>({
      type: 'input',
      name: 'value',
      message,
      ...(options?.default !== undefined ? { default: options.default } : {}),
    });
    return value;
  }

  public async password(message: string, options?: AnswerOptions): Promise<string> {
    if (!this.stdinIsTerminal()) {
      return this.readPipedAnswer(message, options);
    }
    const { value } = await inquirer.prompt<{ value: string }>({
      type: 'password',
      name: 'value',
      message
    });
    return value;
  }

  public async select(
    message: string,
    choices: Array<{ name: string; value: string }>,
    options?: AnswerOptions,
  ): Promise<string> {
    if (!this.stdinIsTerminal()) {
      throw this.noTerminalError(message, options?.flag);
    }
    const { value } = await inquirer.prompt<{ value: string }>({
      type: 'list',
      name: 'value',
      message,
      choices,
      pageSize: 10
    });
    return value;
  }

  public async confirm(message: string, defaultValue: boolean, options?: ConfirmOptions): Promise<boolean> {
    const stdin = process.stdin;

    // A confirmation that a flag can skip never reads a non-terminal stdin:
    // a piped answer to a destructive prompt is too easy to get wrong.
    if (options?.skipFlag !== undefined && !this.stdinIsTerminal()) {
      throw this.skippableNoTerminalError(message, options.skipFlag);
    }

    if (!this.stdinIsTerminal() || typeof stdin.setRawMode !== 'function') {
      const answer = (await this.readPipedAnswer(message)).trim();
      if (/^y(es)?$/i.test(answer)) {
        return true;
      }
      if (/^no?$/i.test(answer)) {
        return false;
      }
      return defaultValue;
    }

    let selected = defaultValue;

    const render = (): void => {
      const yes = selected ? CliTheme.accent('▸ Yes') : CliTheme.soft('  Yes');
      const no = !selected ? CliTheme.accent('▸ No') : CliTheme.soft('  No');
      process.stdout.write(`\r${message} ${yes}  ${no}  `);
    };

    return new Promise<boolean>((resolvePromise, rejectPromise) => {
      const wasRaw = stdin.isRaw;
      stdin.setRawMode(true);
      stdin.resume();
      stdin.setEncoding('utf8');

      render();

      const onData = (key: string): void => {
        if (key === '\u001b[D' || key === '\u001b[C') {
          selected = !selected;
          render();
        } else if (key === '\r' || key === '\n') {
          stdin.removeListener('data', onData);
          stdin.setRawMode(wasRaw ?? false);
          stdin.pause();
          process.stdout.write('\n');
          resolvePromise(selected);
        } else if (key === '\u0003') {
          stdin.removeListener('data', onData);
          stdin.setRawMode(wasRaw ?? false);
          stdin.pause();
          rejectPromise(new CancellationError('Operation cancelled by user'));
        }
      };

      stdin.on('data', onData);
    });
  }

  /**
   * Prints the question and returns the next piped line, or refuses once
   * stdin has ended.
   */
  private async readPipedAnswer(message: string, options?: AnswerOptions): Promise<string> {
    process.stdout.write(`${message} `);
    const line = await this.pipedLines().nextLine();
    process.stdout.write('\n');
    if (line === undefined) {
      throw this.noTerminalError(message, options?.flag);
    }
    return line;
  }

  private skippableNoTerminalError(question: string, skipFlag: string): UserError {
    return new UserError(
      `Cannot ask "${question}" because no terminal is attached. Pass ${skipFlag} to proceed without the prompt.`,
    );
  }

  private noTerminalError(question: string, flag: string | undefined): UserError {
    const remedy = flag !== undefined
      ? `Pass ${flag} instead, or run the command in a terminal.`
      : 'Pipe the answer on stdin, or run the command in a terminal.';
    return new UserError(`Cannot ask "${question}": no terminal is attached and stdin holds no answer. ${remedy}`);
  }
}
