import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';
import { CommandAssetList } from '@/cli/domain/interactors/command-asset-list';
import { ResolveTarget, IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IAssetPresenter } from '@/cli/domain/ports/presenters/i-asset-presenter';

export type AssetListDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IAssetPresenter;
  projectRepository: IProjectRepository;
};

/**
 * Creates the `walde asset list` command: prints the site's asset manifest
 * as a table — key, size, last-modified.
 */
export function createAssetListCommand(deps: AssetListDependencies): Command {
  const command = new Command('list');

  command
    .description('List the site\'s asset manifest (key, size, last-modified)')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(async (options: { siteId?: string; target?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const commandAssetList = new CommandAssetList(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader
        );

        await commandAssetList.execute({ siteId: options.siteId, target: options.target });
      });
    });

  return command;
}
