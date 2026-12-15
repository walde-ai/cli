import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createCloudApiCommandGroup, CloudApiCommandGroupDependencies } from './api/index';
import { createCloudPushCommand, CloudPushDependencies } from './push';

export type CloudCommandGroupDependencies = {
  push: CloudPushDependencies;
  api: CloudApiCommandGroupDependencies;
};

export function createCloudCommandGroup(deps: CloudCommandGroupDependencies): Command {
  const command = new Command('cloud');

  command.description('Manage cloud code deployments');
  command.addCommand(withCommonOptions(createCloudPushCommand(deps.push)));
  command.addCommand(withCommonOptions(createCloudApiCommandGroup(deps.api)));

  return command;
}
