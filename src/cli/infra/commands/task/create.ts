import { Command } from 'commander';

import { Runtime } from '@/cli/infra/runtime';
import { CommandTaskCreate } from '@/cli/domain/interactors/command-task-create';

export type TaskCreateDependencies = Record<string, never>;

export function createTaskCreateCommand(_deps: TaskCreateDependencies): Command {
  const command = new Command('create');

  command
    .description('Scaffold a new task in the workspace')
    .requiredOption('--name <Name>', 'PascalCase class name for the task (e.g. ContactForm)')
    .requiredOption('--kind <kind>', 'Task kind (supported today: api, task)')
    .option('--trigger <kind>', 'For --kind task: the trigger it runs under (schedule, event, whatsapp, stripe)')
    .option('--event <name>', 'For --trigger event: the event the task subscribes to, as lead.created')
    .option('--every <duration>', 'For --trigger schedule: an interval, as 15m, 2h or 1d')
    .option('--daily <HH:MM>', 'For --trigger schedule: every day at a wall-clock time, with --time-zone')
    .option('--time-zone <name>', 'The IANA zone of a calendar schedule, as Europe/Rome')
    .option('--trigger-id <id>', 'The id of the trigger inside the task (schedule, on-<event> for an event, on-whatsapp, or on-paid for stripe, by default)')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options: {
      name: string;
      kind: string;
      trigger?: string;
      event?: string;
      every?: string;
      daily?: string;
      timeZone?: string;
      triggerId?: string;
      targetPath?: string;
    }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandTaskCreate();
        await interactor.execute({
          name: options.name,
          kind: options.kind,
          ...(options.trigger !== undefined ? { trigger: options.trigger } : {}),
          ...(options.event !== undefined ? { event: options.event } : {}),
          ...(options.every !== undefined ? { every: options.every } : {}),
          ...(options.daily !== undefined ? { daily: options.daily } : {}),
          ...(options.timeZone !== undefined ? { timeZone: options.timeZone } : {}),
          ...(options.triggerId !== undefined ? { triggerId: options.triggerId } : {}),
          ...(options.targetPath !== undefined ? { targetPath: options.targetPath } : {}),
        });
      });
    });

  return command;
}
