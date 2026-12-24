import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { type SkillCreateDependencies, createSkillCreateCommand } from './create';

export type SkillCommandGroupDependencies = {
  create: SkillCreateDependencies;
};

export function createSkillCommandGroup(deps: SkillCommandGroupDependencies): Command {
  const command = new Command('skill');

  command.description('Manage the skills an agent can load');
  command.addCommand(withCommonOptions(createSkillCreateCommand(deps.create)));

  return command;
}
