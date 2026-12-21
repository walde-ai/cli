import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createTaskCreateCommand, TaskCreateDependencies } from './create';
import { createTaskRunCommand, TaskRunDependencies } from './run';

export type TaskCommandGroupDependencies = {
  create: TaskCreateDependencies;
  run: TaskRunDependencies;
};

export function createTaskCommandGroup(deps: TaskCommandGroupDependencies): Command {
  const command = new Command('task');

  command.description('Manage backend tasks');
  command.addCommand(withCommonOptions(createTaskCreateCommand(deps.create)));
  command.addCommand(withCommonOptions(createTaskRunCommand(deps.run)));

  return command;
}
