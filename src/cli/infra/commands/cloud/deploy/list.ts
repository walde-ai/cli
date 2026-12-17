import { Command } from 'commander';

import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandCloudDeployList } from '@/cli/domain/interactors/command-cloud-deploy-list';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';

import type { CloudDeployCommandDependencies } from './index';

export function createCloudDeployListCommand(deps: CloudDeployCommandDependencies): Command {
  const command = new Command('list');

  command
    .description("List a site's latest cloud code deploys, newest first")
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--limit <n>', 'How many deploys to list, from 1 to 50 (default: 10)')
    .action(async (options: { siteId?: string; target?: string; limit?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandCloudDeployList(
          deps.credentialsProvider,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
          PresenterFactory.createCloudDeployPresenter(),
        );
        await interactor.execute({ siteId: options.siteId, target: options.target, limit: options.limit });
      });
    });

  return command;
}
