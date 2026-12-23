/**
 * Options of a confirmation prompt.
 */
export interface ConfirmOptions {
  /**
   * The flag that skips this prompt, such as `--confirm`. When set and no
   * terminal is attached to stdin, the prompt is not shown: `confirm` throws a
   * `UserError` naming the flag, so the command exits 1 with a clear message.
   */
  readonly skipFlag?: string;
}

/**
 * Options of a prompt that asks for a value.
 */
export interface AnswerOptions {
  /**
   * The flag or argument that supplies the value without the prompt, such as
   * `--user <email>`. It is named in the error raised when no terminal is
   * attached and stdin holds no answer.
   */
  readonly flag?: string;
  /**
   * The flag that skips this prompt, such as `--yes`. When set and no
   * terminal is attached to stdin, the prompt reads no piped answer: `text`
   * throws a `UserError` naming the flag, as `confirm` does.
   */
  readonly skipFlag?: string;
  /**
   * The answer a terminal prompt offers before the user types, such as a
   * suggested repository name. Only `text` shows it; Enter accepts it.
   */
  readonly default?: string;
}

/**
 * Interface for prompt component
 */
export interface IPromptComponent {
  text(message: string, options?: AnswerOptions): Promise<string>;
  password(message: string, options?: AnswerOptions): Promise<string>;
  select(message: string, choices: Array<{ name: string; value: string }>, options?: AnswerOptions): Promise<string>;
  confirm(message: string, defaultValue: boolean, options?: ConfirmOptions): Promise<boolean>;
}
