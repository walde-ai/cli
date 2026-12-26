import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { type AgentCheckDependencies, createAgentCheckCommand } from './check';
import { type AgentCreateDependencies, createAgentCreateCommand } from './create';
import { type AgentProfileCreateDependencies, createAgentProfileCommandGroup } from './profile';

export type AgentCommandGroupDependencies = {
  create: AgentCreateDependencies;
  profile: { create: AgentProfileCreateDependencies };
  check: AgentCheckDependencies;
};

export function createAgentCommandGroup(deps: AgentCommandGroupDependencies): Command {
  const command = new Command('agent');

  command.description('Manage the agents of the site');
  command.addCommand(withCommonOptions(createAgentCreateCommand(deps.create)));
  command.addCommand(withCommonOptions(createAgentProfileCommandGroup(deps.profile)));
  command.addCommand(withCommonOptions(createAgentCheckCommand(deps.check)));

  return command;
}
