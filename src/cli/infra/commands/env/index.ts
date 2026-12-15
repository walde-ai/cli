import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createEnvDeleteCommand } from './delete';
import { createEnvListCommand, EnvCommandDependencies } from './list';
import { createEnvPropagateCommand } from './propagate';
import { createEnvRotateKeyCommand } from './rotate-key';
import { createEnvSetCommand } from './set';

export type EnvCommandGroupDependencies = {
  list: EnvCommandDependencies;
  set: EnvCommandDependencies;
  delete: EnvCommandDependencies;
  propagate: EnvCommandDependencies;
  rotateKey: EnvCommandDependencies;
};

export function createEnvCommandGroup(deps: EnvCommandGroupDependencies): Command {
  const command = new Command('env');

  command.description('Manage site environment variables and secrets');

  command.addCommand(withCommonOptions(createEnvListCommand(deps.list)));
  command.addCommand(withCommonOptions(createEnvSetCommand(deps.set)));
  command.addCommand(withCommonOptions(createEnvDeleteCommand(deps.delete)));
  command.addCommand(withCommonOptions(createEnvPropagateCommand(deps.propagate)));
  command.addCommand(withCommonOptions(createEnvRotateKeyCommand(deps.rotateKey)));

  return command;
}
