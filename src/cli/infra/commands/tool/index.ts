import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { type ToolCreateDependencies, createToolCreateCommand } from './create';
import { type ToolRunDependencies, createToolRunCommand } from './run';

export type ToolCommandGroupDependencies = {
  create: ToolCreateDependencies;
  run: ToolRunDependencies;
};

export function createToolCommandGroup(deps: ToolCommandGroupDependencies): Command {
  const command = new Command('tool');

  command.description('Manage the tools an agent can call');
  command.addCommand(withCommonOptions(createToolCreateCommand(deps.create)));
  command.addCommand(withCommonOptions(createToolRunCommand(deps.run)));

  return command;
}
