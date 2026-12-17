import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createPresetAddCommand, PresetAddDependencies } from './add';
import { createPresetInfoCommand, PresetInfoDependencies } from './info';

export type PresetCommandGroupDependencies = {
  add: PresetAddDependencies;
  info: PresetInfoDependencies;
};

export function createPresetCommandGroup(deps: PresetCommandGroupDependencies): Command {
  const command = new Command('preset');

  command.description('Add and inspect presets: ready-made user pools and APIs in dev/cloud/src/presets');

  command.addCommand(withCommonOptions(createPresetAddCommand(deps.add)));
  command.addCommand(withCommonOptions(createPresetInfoCommand(deps.info)));

  return command;
}
