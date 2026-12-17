import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandCloudError } from '@/cli/domain/interactors/command-cloud-error';
import { IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudErrorPresenter } from '@/cli/domain/ports/presenters/i-cloud-error-presenter';
import { Runtime } from '@/cli/infra/runtime';

export type CloudErrorDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: ICloudErrorPresenter;
  projectRepository: IProjectRepository;
};

export function createCloudErrorCommand(deps: CloudErrorDependencies): Command {
  const command = new Command('error');

  command
    .description('Find the failure behind a cloud-code error id (the "error id" of an Internal error answer)')
    .argument('<errorId>', 'The error id a 500 answer carried')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--json', 'Print the record as JSON')
    .action(async (errorId: string, options: { siteId?: string; target?: string; json?: boolean }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandCloudError(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
        );
        await interactor.execute({ errorId, siteId: options.siteId, target: options.target, json: options.json });
      });
    });

  return command;
}
