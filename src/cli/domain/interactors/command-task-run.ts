import { LOCAL_DEV_SERVER_PORT, MakeWaldeWorkspace } from '@walde.ai/sdk';
import type { WaldeError } from '@walde.ai/sdk';
import { WaldeConfigurationError, WaldeValidationError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ITriggerRunPresenter } from '@/cli/domain/ports/presenters/i-trigger-run-presenter';

export interface CommandTaskRunOptions {
  /** The name of the task, which is the name of its file. */
  taskName: string;
  /** The id of the trigger to deliver. */
  triggerId: string;
  /** JSON: the payload of an event trigger, which it requires, or a value that replaces the schedule's static input for this run. */
  data?: string;
  /** The port `walde dev` serves on. */
  port?: number;
}

/**
 * Command interactor for `walde task run <task> --trigger <triggerId>`.
 *
 * Delivers one trigger to the running `walde dev`, which runs the Task the
 * way a deployed queue would — a tick of a schedule, or an event of an
 * event trigger, whose payload `--data` carries and which it requires —
 * and hands the outcome to the presenter, which prints it and sets the
 * exit code: 0 when the Task succeeded, 1 otherwise. A `--data` that is
 * not JSON, an event trigger without `--data`, a task or a trigger the
 * workspace does not declare, and a dev server that is not running are
 * refused with a message and the exit code 1.
 *
 * Under `walde dev` no trigger fires by itself: this command, and
 * `walde event emit`, are how one runs.
 */
export class CommandTaskRun {
  constructor(private readonly presenter: ITriggerRunPresenter) {}

  async execute(options: CommandTaskRunOptions): Promise<void> {
    const data = parseData(options.data);
    const port = options.port ?? LOCAL_DEV_SERVER_PORT;

    const result = await MakeWaldeWorkspace()
      .localTriggers({ port })
      .run({ taskName: options.taskName, triggerId: options.triggerId, ...(data !== undefined ? { data } : {}) })
      .resolve();

    if (result.isErr()) {
      this.refuse(result.unwrapErr());
      return;
    }
    this.presenter.presentRun(result.unwrap());
  }

  private refuse(error: WaldeError): void {
    if (error instanceof WaldeValidationError && (error.details ?? {})['code'] === 'event-needs-data') {
      // An event trigger delivers the event's payload: without --data there is nothing to deliver.
      throw new UserError('An event trigger needs --data with the event payload.');
    }
    if (error instanceof WaldeValidationError && (error.details ?? {})['code'] === 'invalid-body') {
      throw new UserError(error.message);
    }
    if (error instanceof WaldeValidationError && (error.details ?? {})['code'] !== undefined) {
      this.presenter.presentUnknownTrigger(error.message);
      return;
    }
    if (error instanceof WaldeConfigurationError) {
      this.presenter.presentDevNotRunning(error.message);
      return;
    }
    throw new UserError(error.message);
  }
}

function parseData(data: string | undefined): unknown {
  if (data === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(data);
  } catch (error) {
    throw new UserError(`walde task run --data must be JSON; received "${data}" (${error instanceof Error ? error.message : String(error)}).`);
  }
}
