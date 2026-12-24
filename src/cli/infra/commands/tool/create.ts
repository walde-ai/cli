import { Command } from 'commander';

import { CommandToolCreate } from '@/cli/domain/interactors/command-tool-create';
import { ToolPresenterV1 } from '@/cli/infra/presenters/tool-presenter-v1';
import { Runtime } from '@/cli/infra/runtime';

export type ToolCreateDependencies = Record<string, never>;

export function createToolCreateCommand(_deps: ToolCreateDependencies): Command {
  return new Command('create')
    .description('Scaffold a new agent tool in the workspace')
    .requiredOption('--name <Name>', 'PascalCase class name for the tool (e.g. GetOrder)')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options: { name: string; targetPath?: string }) => {
      await new Runtime().run(async () => {
        await new CommandToolCreate(new ToolPresenterV1()).execute({
          name: options.name,
          ...(options.targetPath !== undefined ? { targetPath: options.targetPath } : {}),
        });
      });
    });
}
