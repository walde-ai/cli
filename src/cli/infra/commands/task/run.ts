import { Command } from 'commander';

import { Runtime } from '@/cli/infra/runtime';
import { CommandTaskRun } from '@/cli/domain/interactors/command-task-run';
import { TriggerRunPresenterJson } from '@/cli/infra/presenters/trigger-run-presenter-json';
import { TriggerRunPresenterV1 } from '@/cli/infra/presenters/trigger-run-presenter-v1';
import { LOCAL_DEV_SERVER_PORT } from '@walde.ai/sdk';

export type TaskRunDependencies = Record<string, never>;

export function createTaskRunCommand(_deps: TaskRunDependencies): Command {
  const command = new Command('run');

  command
    .description('Deliver a trigger of a task to the running walde dev and report the outcome')
    .argument('<task>', 'The name of the task (its file\'s name)')
    .requiredOption('--trigger <id>', 'The id of the trigger to deliver')
    .option('--data <json>', 'For an event trigger, its payload (required); for a schedule, JSON delivered in place of its static input')
    .option('--port <port>', `The port walde dev serves on (${LOCAL_DEV_SERVER_PORT})`, Number, LOCAL_DEV_SERVER_PORT)
    .option('--format <format>', 'Output format: text or json', 'text')
    .action(async (task: string, options: { trigger: string; data?: string; port: number; format: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandTaskRun(selectPresenter(options.format));
        await interactor.execute({
          taskName: task,
          triggerId: options.trigger,
          ...(options.data !== undefined ? { data: options.data } : {}),
          port: options.port,
        });
      });
    });

  return command;
}

function selectPresenter(format: string) {
  if (format === 'json') {
    return new TriggerRunPresenterJson();
  }
  if (format !== 'text') {
    throw new Error(`Unknown output format "${format}"; use text or json.`);
  }
  return new TriggerRunPresenterV1();
}
