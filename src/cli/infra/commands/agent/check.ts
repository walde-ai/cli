import { Command } from 'commander';

import { CommandAgentCheck, type CommandAgentCheckOptions } from '@/cli/domain/interactors/command-agent-check';
import { AgentPresenterV1 } from '@/cli/infra/presenters/agent-presenter-v1';
import { Runtime } from '@/cli/infra/runtime';

export type AgentCheckDependencies = Record<string, never>;

export function createAgentCheckCommand(_deps: AgentCheckDependencies): Command {
  return new Command('check')
    .description('Check the agents of the workspace on this machine, and show what a profile or an agent step has')
    .argument('[profile]', 'Name of the profile to show (e.g. support-chat); every profile and agent step when omitted')
    .option('--step <name>', 'Name of the agent step to show (e.g. classify)')
    .option('--input <json>', 'Input of the step as JSON: checks it and shows the first message of a run')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (profile: string | undefined, options: Omit<CommandAgentCheckOptions, 'profile'>) => {
      await new Runtime().run(async () => {
        await new CommandAgentCheck(new AgentPresenterV1()).execute({ ...options, ...(profile !== undefined ? { profile } : {}) });
      });
    });
}
