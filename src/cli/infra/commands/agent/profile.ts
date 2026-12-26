import { Command } from 'commander';

import { CommandAgentProfileCreate, type CommandAgentProfileCreateOptions } from '@/cli/domain/interactors/command-agent-profile-create';
import { AgentPresenterV1 } from '@/cli/infra/presenters/agent-presenter-v1';
import { Runtime } from '@/cli/infra/runtime';
import { withCommonOptions } from '../common-options';

export type AgentProfileCreateDependencies = Record<string, never>;

function createAgentProfileCreateCommand(_deps: AgentProfileCreateDependencies): Command {
  return new Command('create')
    .description('Scaffold a new profile of an agent in the workspace')
    .requiredOption('--name <Name>', 'PascalCase class name for the profile (e.g. SupportChat)')
    .requiredOption('--agent <Agent>', 'Class name of the agent it runs (e.g. Support)')
    .requiredOption('--model <model>', 'Model the agent thinks with (e.g. anthropic/claude-opus-5-5)')
    .option('--size <size>', 'Size of the container of each run (default: c1.medium)')
    .option('--chat-name <name>', 'Name people see in the chats; offers the profile as a chat')
    .option('--chat-description <text>', 'What people can ask it')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options: CommandAgentProfileCreateOptions) => {
      await new Runtime().run(async () => {
        await new CommandAgentProfileCreate(new AgentPresenterV1()).execute(options);
      });
    });
}

export function createAgentProfileCommandGroup(deps: { readonly create: AgentProfileCreateDependencies }): Command {
  const command = new Command('profile');

  command.description('Manage the profiles of the agents: a model, a container and a chat');
  command.addCommand(withCommonOptions(createAgentProfileCreateCommand(deps.create)));

  return command;
}
