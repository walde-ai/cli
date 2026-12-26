import * as fs from 'fs';
import * as path from 'path';

import { FileWorkspaceConfigRepo, LOCAL_DEV_SERVER_PORT, MakeWaldeWorkspace } from '@walde.ai/sdk';
import type { WaldeError } from '@walde.ai/sdk';
import { WaldeConfigurationError, WaldeValidationError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { IEventEmitPresenter } from '@/cli/domain/ports/presenters/i-event-emit-presenter';

export interface CommandEventEmitOptions {
  /** The event name, which a task of the workspace must subscribe to. */
  name: string;
  /** JSON, the payload of the event; required, and an object. */
  data?: string;
  /** Optional explicit target path; defaults to the nearest workspace root. */
  targetPath?: string;
  /** The port `walde dev` serves on. */
  port?: number;
}

/**
 * Command interactor for `walde event emit <name> --data <json>`.
 *
 * Publishes an application event to the tasks of the running `walde dev`
 * that subscribe to its name, which run the way a deployed event queue
 * would make them, and hands the deliveries to the presenter, which prints
 * one line per subscriber with its outcome and sets the exit code 0. The
 * command requires a workspace, reads the project's subscribed event names
 * from its task files the way the push reads them, and refuses a name
 * nothing subscribes to before any request, unless the project has workflows: within one project every task
 * is local, so an event with no subscriber is a typo or a missing trigger.
 * A `--data` that is missing or not a JSON object, a dev server that is not
 * running, and a workspace that cannot be found are refused with the exit
 * code 1.
 */
export class CommandEventEmit {
  constructor(private readonly presenter: IEventEmitPresenter) {}

  async execute(options: CommandEventEmitOptions): Promise<void> {
    const data = parseData(options.data);
    const targetPath = await this.resolveTargetPath(options.targetPath);
    const port = options.port ?? LOCAL_DEV_SERVER_PORT;

    const triggers = await MakeWaldeWorkspace()
      .localTasks({ path: targetPath })
      .triggers()
      .resolve();
    if (triggers.isErr()) {
      throw new UserError(triggers.unwrapErr());
    }
    const subscribed = [...new Set(triggers.unwrap().flatMap((task) => task.triggers.flatMap((trigger) => trigger.eventName !== undefined ? [trigger.eventName] : [])))].sort();
    // Reading a workflow takes a compiler, so the dev server says whether one starts on this event.
    if (!subscribed.includes(options.name) && !hasWorkflows(targetPath)) {
      this.presenter.presentUnknownEvent(`No task subscribes to ${options.name}. ${subscribed.length > 0 ? `Subscribed events: ${subscribed.join(', ')}.` : 'This workspace subscribes to none; create a task with walde task create --kind task --trigger event --event <name>.'}`);
      return;
    }

    const result = await MakeWaldeWorkspace()
      .localEvents({ port })
      .emit({ name: options.name, data })
      .resolve();

    if (result.isErr()) {
      this.refuse(result.unwrapErr());
      return;
    }
    const { eventId, delivered, started } = result.unwrap();
    this.presenter.presentPublished({ name: options.name, eventId, delivered, ...(started === undefined ? {} : { started }) });
  }

  private refuse(error: WaldeError): void {
    if (error instanceof WaldeValidationError) {
      this.presenter.presentUnknownEvent(error.message);
      return;
    }
    if (error instanceof WaldeConfigurationError) {
      this.presenter.presentDevNotRunning(error.message);
      return;
    }
    throw new UserError(error.message);
  }

  private async resolveTargetPath(explicitPath?: string): Promise<string> {
    if (explicitPath) {
      return path.resolve(explicitPath);
    }

    const repo = new FileWorkspaceConfigRepo();
    const found = await repo.findWorkspaceWithRoot();

    if (!found) {
      throw new UserError(
        'walde event emit publishes the events of a workspace, but no walde.json was found in the current directory or any parent directory. ' +
          'Run the command inside the project, or pass --target-path.',
      );
    }

    return found.rootPath;
  }
}

function hasWorkflows(targetPath: string): boolean {
  const directory = path.join(targetPath, 'dev/cloud/src/workflows');
  return fs.existsSync(directory) && fs.readdirSync(directory).some((file) => file.endsWith('.ts'));
}

function parseData(data: string | undefined): Record<string, unknown> {
  if (data === undefined) {
    throw new UserError('walde event emit requires --data with the event payload, as a JSON object; received none.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch (error) {
    throw new UserError(`walde event emit --data must be JSON; received "${data}" (${error instanceof Error ? error.message : String(error)}).`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new UserError(`walde event emit --data must be a JSON object, the payload of the event; received "${data}".`);
  }
  return parsed as Record<string, unknown>;
}
