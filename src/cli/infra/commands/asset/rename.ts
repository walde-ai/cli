import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';
import { CommandAssetRename } from '@/cli/domain/interactors/command-asset-rename';
import { ResolveTarget, IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IAssetPresenter } from '@/cli/domain/ports/presenters/i-asset-presenter';

export type AssetRenameDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IAssetPresenter;
  projectRepository: IProjectRepository;
};

/**
 * Creates the `walde asset rename <oldKey> <newKey>` command. No
 * confirmation (a rename is non-destructive); invalidates the cache
 * afterwards unless `--no-cache-invalidation` is set.
 */
export function createAssetRenameCommand(deps: AssetRenameDependencies): Command {
  const command = new Command('rename');

  command
    .description('Rename an asset, moving it and preserving its bytes')
    .argument('<oldKey>', 'Current asset key')
    .argument('<newKey>', 'New asset key')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--no-cache-invalidation', 'Skip automatic CloudFront cache invalidation after rename')
    .action(async (oldKey: string, newKey: string, options: { siteId?: string; target?: string; cacheInvalidation?: boolean }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const commandAssetRename = new CommandAssetRename(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader
        );

        await commandAssetRename.execute({
          oldKey,
          newKey,
          siteId: options.siteId,
          target: options.target,
          noCacheInvalidation: options.cacheInvalidation === false
        });
      });
    });

  return command;
}
