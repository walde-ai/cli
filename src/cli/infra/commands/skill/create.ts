import { Command } from 'commander';

import { CommandSkillCreate } from '@/cli/domain/interactors/command-skill-create';
import { SkillPresenterV1 } from '@/cli/infra/presenters/skill-presenter-v1';
import { Runtime } from '@/cli/infra/runtime';

export type SkillCreateDependencies = Record<string, never>;

export function createSkillCreateCommand(_deps: SkillCreateDependencies): Command {
  return new Command('create')
    .description('Scaffold a new agent skill in the workspace')
    .requiredOption('--name <Name>', 'PascalCase class name for the skill (e.g. Refunds)')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options: { name: string; targetPath?: string }) => {
      await new Runtime().run(async () => {
        await new CommandSkillCreate(new SkillPresenterV1()).execute({
          name: options.name,
          ...(options.targetPath !== undefined ? { targetPath: options.targetPath } : {}),
        });
      });
    });
}
