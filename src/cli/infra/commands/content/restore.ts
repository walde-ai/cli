import { Command } from 'commander';
import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';
import { CommandContentRestore } from '@/cli/domain/interactors/command-content-restore';
import { ResolveTarget, IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';

export type ContentRestoreDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IContentPresenter;
  projectRepository: IProjectRepository;
};

/**
 * Creates the `walde content restore <contentId>` command: the inverse of
 * `walde content delete`, putting a soft-deleted content item back.
 */
export function createContentRestoreCommand(deps: ContentRestoreDependencies): Command {
  const command = new Command('restore');

  command
    .description('Restore a soft-deleted content item')
    .argument('<contentId>', 'Content identifier to restore')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to deploy to (default: prod)')
    .option('--no-cache-invalidation', 'Skip automatic CloudFront cache invalidation after restore')
    .action(async (contentId: string, options: { siteId?: string; target?: string; cacheInvalidation?: boolean }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const commandContentRestore = new CommandContentRestore(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader
        );

        await commandContentRestore.execute({
          contentId,
          siteId: options.siteId,
          target: options.target,
          noCacheInvalidation: options.cacheInvalidation === false
        });
      });
    });

  return command;
}
