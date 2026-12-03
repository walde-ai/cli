import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';
import { CommandAssetDelete } from '@/cli/domain/interactors/command-asset-delete';
import { ResolveTarget, IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IAssetPresenter } from '@/cli/domain/ports/presenters/i-asset-presenter';

export type AssetDeleteDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IAssetPresenter;
  projectRepository: IProjectRepository;
};

/**
 * Creates the `walde asset delete <key>` command. Asks for confirmation
 * naming the key unless `--confirm` is passed, and invalidates the cache
 * afterwards unless `--no-cache-invalidation` is set.
 */
export function createAssetDeleteCommand(deps: AssetDeleteDependencies): Command {
  const command = new Command('delete');

  command
    .description('Delete an asset and its manifest entry')
    .argument('<key>', 'Asset key to delete')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--confirm', 'Skip the deletion confirmation prompt')
    .option('--no-cache-invalidation', 'Skip automatic CloudFront cache invalidation after deletion')
    .action(async (key: string, options: { siteId?: string; target?: string; confirm?: boolean; cacheInvalidation?: boolean }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const commandAssetDelete = new CommandAssetDelete(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader
        );

        await commandAssetDelete.execute({
          key,
          siteId: options.siteId,
          target: options.target,
          confirm: options.confirm,
          noCacheInvalidation: options.cacheInvalidation === false
        });
      });
    });

  return command;
}
