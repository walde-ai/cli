import type { ToolOutcomeDocument } from '@walde.ai/sdk';

/** The tool a scaffold wrote. */
export interface ToolCreatedOutput {
  /** The name given on the command line. */
  readonly name: string;
  /** The file, relative to the project root. */
  readonly fileName: string;
  readonly className: string;
  /** The name the model sees. */
  readonly toolName: string;
}

/** One run of a tool in the running `walde dev`. */
export interface ToolRunOutput {
  /** The name the model sees. */
  readonly toolName: string;
  readonly outcome: ToolOutcomeDocument;
}

/**
 * What `walde tool` prints. A presenter sets the exit code a run asks for: 0
 * when the tool succeeded, 1 otherwise.
 */
export interface IToolPresenter {
  presentToolCreated(output: ToolCreatedOutput): void;
  presentRun(output: ToolRunOutput): void;
  /** The workspace has no such tool; the message names the ones it has. */
  presentUnknownTool(message: string): void;
  /** No `walde dev` listens on the port; the message names the port and the command. */
  presentDevNotRunning(message: string): void;
}
