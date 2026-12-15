import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createTaskCreateCommand, TaskCreateDependencies } from './create';

export type TaskCommandGroupDependencies = {
  create: TaskCreateDependencies;
};

export function createTaskCommandGroup(deps: TaskCommandGroupDependencies): Command {
  const command = new Command('task');

  command.description('Manage backend tasks');
  command.addCommand(withCommonOptions(createTaskCreateCommand(deps.create)));

  return command;
}
