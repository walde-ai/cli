import { Command } from 'commander';

import { CredentialsProvider } from '@walde.ai/sdk';

import { IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

import { withCommonOptions } from '../../common-options';
import { createCloudDeployListCommand } from './list';
import { createCloudDeployStatusCommand } from './status';

export type CloudDeployCommandDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  projectRepository: IProjectRepository;
};

export type CloudDeployCommandGroupDependencies = CloudDeployCommandDependencies;

export function createCloudDeployCommandGroup(deps: CloudDeployCommandGroupDependencies): Command {
  const command = new Command('deploy');

  command.description("Read a site's cloud code deploys and their outcome");
  command.addCommand(withCommonOptions(createCloudDeployListCommand(deps)));
  command.addCommand(withCommonOptions(createCloudDeployStatusCommand(deps)));

  return command;
}
