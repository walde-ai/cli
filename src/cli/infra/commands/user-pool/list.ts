import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandUserPoolList } from '@/cli/domain/interactors/command-user-pool-list';
import { IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { Runtime } from '@/cli/infra/runtime';

export type UserPoolListDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  projectRepository: IProjectRepository;
};

export function createUserPoolListCommand(deps: UserPoolListDependencies): Command {
  const command = new Command('list');

  command
    .description('List the user pools of a deployed site or the local workspace')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--local', 'List user pools declared locally in dev/cloud/src/user-pools', false)
    .option('--target-path <path>', 'Project root path for --local (defaults to nearest workspace root)')
    .action(async (options: { siteId?: string; target?: string; local?: boolean; targetPath?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const interactor = new CommandUserPoolList(
          deps.credentialsProvider,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
        );
        await interactor.execute({
          siteId: options.siteId,
          target: options.target,
          local: options.local === true,
          targetPath: options.targetPath,
        });
      });
    });

  return command;
}
