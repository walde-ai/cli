import { Command } from 'commander';

import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandCloudDeployStatus } from '@/cli/domain/interactors/command-cloud-deploy-status';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';

import type { CloudDeployCommandDependencies } from './index';

export function createCloudDeployStatusCommand(deps: CloudDeployCommandDependencies): Command {
  const command = new Command('status');

  command
    .description('Show where one cloud code deploy stands (the latest one without an id)')
    .argument('[deploy-id]', 'The deploy to read, as walde cloud deploy list prints it')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(async (deployId: string | undefined, options: { siteId?: string; target?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandCloudDeployStatus(
          deps.credentialsProvider,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
          PresenterFactory.createCloudDeployPresenter(),
        );
        await interactor.execute({ siteId: options.siteId, target: options.target, deployId });
      });
    });

  return command;
}
