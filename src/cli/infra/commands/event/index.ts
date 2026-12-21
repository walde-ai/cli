import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createEventEmitCommand, EventEmitDependencies } from './emit';

export type EventCommandGroupDependencies = {
  emit: EventEmitDependencies;
};

export function createEventCommandGroup(deps: EventCommandGroupDependencies): Command {
  const command = new Command('event');

  command.description('Publish application events to the tasks of walde dev');
  command.addCommand(withCommonOptions(createEventEmitCommand(deps.emit)));

  return command;
}
