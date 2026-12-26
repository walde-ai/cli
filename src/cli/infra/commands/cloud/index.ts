import { Command } from 'commander';

import { withCommonOptions } from '../common-options';
import { createCloudApiCommandGroup, CloudApiCommandGroupDependencies } from './api/index';
import { createCloudPushCommand, CloudPushDependencies } from './push';
import { createCloudDeployCommandGroup, CloudDeployCommandGroupDependencies } from './deploy/index';
import { createCloudErrorCommand, CloudErrorDependencies } from './error';
import { createCloudVersionCommandGroup, type CloudVersionCommandGroupDependencies } from './version/index';

export type CloudCommandGroupDependencies = {
  push: CloudPushDependencies;
  api: CloudApiCommandGroupDependencies;
  deploy: CloudDeployCommandGroupDependencies;
  error: CloudErrorDependencies;
  version: CloudVersionCommandGroupDependencies;
};

export function createCloudCommandGroup(deps: CloudCommandGroupDependencies): Command {
  const command = new Command('cloud');

  command.description('Manage cloud code deployments');
  command.addCommand(withCommonOptions(createCloudPushCommand(deps.push)));
  command.addCommand(withCommonOptions(createCloudApiCommandGroup(deps.api)));
  command.addCommand(withCommonOptions(createCloudDeployCommandGroup(deps.deploy)));
  command.addCommand(withCommonOptions(createCloudErrorCommand(deps.error)));
  command.addCommand(withCommonOptions(createCloudVersionCommandGroup(deps.version)));

  return command;
}
