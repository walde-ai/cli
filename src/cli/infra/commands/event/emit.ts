import { Command } from 'commander';

import { LOCAL_DEV_SERVER_PORT } from '@walde.ai/sdk';

import { Runtime } from '@/cli/infra/runtime';
import { CommandEventEmit } from '@/cli/domain/interactors/command-event-emit';
import { EventEmitPresenterJson } from '@/cli/infra/presenters/event-emit-presenter-json';
import { EventEmitPresenterV1 } from '@/cli/infra/presenters/event-emit-presenter-v1';

export type EventEmitDependencies = Record<string, never>;

export function createEventEmitCommand(_deps: EventEmitDependencies): Command {
  const command = new Command('emit');

  command
    .description('Publish an application event to the tasks and workflows of the running walde dev that subscribe to it')
    .argument('<name>', 'The event name, which a task or a workflow of the project subscribes to')
    // Not a requiredOption on purpose: the interactor refuses a missing --data with the message that names the payload, before any request.
    .option('--data <json>', 'The payload of the event, a JSON object (required)')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .option('--port <port>', `The port walde dev serves on (${LOCAL_DEV_SERVER_PORT})`, Number, LOCAL_DEV_SERVER_PORT)
    .option('--format <format>', 'Output format: text or json', 'text')
    .action(async (name: string, options: { data?: string; targetPath?: string; port: number; format: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandEventEmit(selectPresenter(options.format));
        await interactor.execute({
          name,
          ...(options.data !== undefined ? { data: options.data } : {}),
          ...(options.targetPath !== undefined ? { targetPath: options.targetPath } : {}),
          port: options.port,
        });
      });
    });

  return command;
}

function selectPresenter(format: string) {
  if (format === 'json') {
    return new EventEmitPresenterJson();
  }
  if (format !== 'text') {
    throw new Error(`Unknown output format "${format}"; use text or json.`);
  }
  return new EventEmitPresenterV1();
}
