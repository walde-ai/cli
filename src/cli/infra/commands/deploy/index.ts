import { Command } from 'commander';

import { CredentialsProvider } from '@walde.ai/sdk';

import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

import { withCommonOptions } from '../common-options';
import { createDeployListCommand } from './list';
import { createDeployRestoreCommand } from './restore';
import { createDeployStatusCommand } from './status';

export type DeployCommandDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
};

export type DeployCommandGroupDependencies = DeployCommandDependencies;

/**
 * Creates the `deploy` command group: the deploy history of a project.
 *
 *   - `deploy list`              — the changes and where each one is live, or a stage's deployments
 *   - `deploy restore <commit>`  — deploy a recorded change to a stage
 *   - `deploy status [<ref>]`    — what a stage shows now, or one deployment
 */
export function createDeployCommandGroup(deps: DeployCommandGroupDependencies): Command {
  const command = new Command('deploy');

  command.description("Read a project's deploy history and deploy any change to any stage");
  command.addCommand(withCommonOptions(createDeployListCommand(deps)));
  command.addCommand(withCommonOptions(createDeployRestoreCommand(deps)));
  command.addCommand(withCommonOptions(createDeployStatusCommand(deps)));

  return command;
}
