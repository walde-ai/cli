import { Command } from 'commander';
import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandEnvList } from '@/cli/domain/interactors/command-env-list';
import { IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IEnvPresenter } from '@/cli/domain/ports/presenters/i-env-presenter';
import { Runtime } from '@/cli/infra/runtime';

export type EnvCommandDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IEnvPresenter;
  projectRepository: IProjectRepository;
};

export function createEnvListCommand(deps: EnvCommandDependencies): Command {
  const command = new Command('list');

  command
    .description('List the declared environment variables and secrets of a site')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(async (options: { siteId?: string; target?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandEnvList(
          deps.credentialsProvider,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
          deps.presenter,
        );
        await interactor.execute({
          siteId: options.siteId,
          target: options.target,
        });
      });
    });

  return command;
}
