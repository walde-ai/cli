import { Command } from 'commander';

import { Runtime } from '@/cli/infra/runtime';
import { CommandTaskCreate } from '@/cli/domain/interactors/command-task-create';

export type TaskCreateDependencies = Record<string, never>;

export function createTaskCreateCommand(_deps: TaskCreateDependencies): Command {
  const command = new Command('create');

  command
    .description('Scaffold a new task in the workspace')
    .requiredOption('--name <Name>', 'PascalCase class name for the task (e.g. ContactForm)')
    .requiredOption('--kind <kind>', 'Task kind (supported today: api)')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options: { name: string; kind: string; targetPath?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandTaskCreate();
        await interactor.execute({
          name: options.name,
          kind: options.kind,
          targetPath: options.targetPath,
        });
      });
    });

  return command;
}
