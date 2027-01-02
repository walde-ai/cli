import { MakeWaldeWorkspace, WaldeConfigurationError, WaldeValidationError, toolNameOf } from '@walde.ai/sdk';
import type { CaseUser, WaldeError, WaldeRunPerson } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IToolPresenter } from '@/cli/domain/ports/presenters/i-tool-presenter';

export interface CommandToolRunOptions {
  /** The name of the tool's file, `get-order`. */
  toolName: string;
  /** JSON: the input, as the model would send it. */
  data: string;
  /** JSON: the person of the run, with `email`, `name`, `language` and, for a user of a user pool, `user`; nobody when omitted. */
  person?: string;
  /** The port `walde dev` serves on. */
  port: number;
}

/**
 * `walde tool run <tool> --data <json>`: runs one tool in the running `walde
 * dev`, with no agent and no model, and hands the outcome to the presenter,
 * which prints it and sets the exit code. An option that is not the JSON it
 * must be is refused before anything is called.
 */
export class CommandToolRun {
  constructor(private readonly presenter: IToolPresenter) {}

  async execute(options: CommandToolRunOptions): Promise<void> {
    const data = parseJson('--data', options.data);
    const person = options.person === undefined ? null : parsePerson(options.person);
    const result = await MakeWaldeWorkspace()
      .localTools({ port: options.port })
      .run({ toolName: options.toolName, data, person })
      .resolve();
    if (result.isErr()) {
      this.refuse(result.unwrapErr());
      return;
    }
    this.presenter.presentRun({ toolName: toolNameOf(options.toolName), outcome: result.unwrap() });
  }

  private refuse(error: WaldeError): void {
    if (error instanceof WaldeValidationError && error.details?.['code'] === 'unknown-tool') {
      this.presenter.presentUnknownTool(error.message);
      return;
    }
    if (error instanceof WaldeConfigurationError) {
      this.presenter.presentDevNotRunning(error.message);
      return;
    }
    throw new UserError(error.message);
  }
}

function parseJson(option: string, value: string): unknown {
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new UserError(`walde tool run ${option} must be JSON; received "${value}" (${error instanceof Error ? error.message : String(error)}).`);
  }
}

/** `walde dev` checks the form of `user`, and its refusal is what the command prints. */
function parsePerson(value: string): WaldeRunPerson {
  const parsed = parseJson('--person', value);
  const { email, name, language, user } = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as Record<string, unknown>;
  if (typeof email !== 'string' || typeof name !== 'string' || typeof language !== 'string') {
    throw new UserError('walde tool run --person must have the members "email", "name" and "language", each a string.');
  }
  return { email, name, language, ...(user === undefined ? {} : { user: user as CaseUser }) };
}
