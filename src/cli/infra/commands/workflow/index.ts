import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createWorkflowAnswerCommand } from './answer';
import { createWorkflowSkipCommand, type LocalWorkflowDependencies } from './skip';
import { createWorkflowStartCommand, WorkflowStartDependencies } from './start';

export type WorkflowCommandGroupDependencies = {
  start: WorkflowStartDependencies;
  /** What the commands need that exist only under `walde dev`. */
  local: LocalWorkflowDependencies;
};

export function createWorkflowCommandGroup(deps: WorkflowCommandGroupDependencies): Command {
  const command = new Command('workflow');

  command.description('Run the workflows of a site');
  command.addCommand(withCommonOptions(createWorkflowStartCommand(deps.start)));
  command.addCommand(withCommonOptions(createWorkflowSkipCommand(deps.local)));
  command.addCommand(withCommonOptions(createWorkflowAnswerCommand(deps.local)));

  return command;
}
