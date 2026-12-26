import { Command } from 'commander';

import { CommandAgentCreate, type CommandAgentCreateOptions } from '@/cli/domain/interactors/command-agent-create';
import { AgentPresenterV1 } from '@/cli/infra/presenters/agent-presenter-v1';
import { Runtime } from '@/cli/infra/runtime';

export type AgentCreateDependencies = Record<string, never>;

export function createAgentCreateCommand(_deps: AgentCreateDependencies): Command {
  return new Command('create')
    .description('Scaffold a new agent in the workspace')
    .requiredOption('--name <Name>', 'PascalCase class name for the agent (e.g. Support)')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async ({ name, targetPath }: CommandAgentCreateOptions) => {
      await new Runtime().run(async () => {
        await new CommandAgentCreate(new AgentPresenterV1()).execute({ name, ...(targetPath !== undefined ? { targetPath } : {}) });
      });
    });
}
