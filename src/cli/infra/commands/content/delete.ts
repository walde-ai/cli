import { Command } from 'commander';
import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';
import { CommandContentDelete } from '@/cli/domain/interactors/command-content-delete';
import { ResolveTarget, IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';

export type ContentDeleteDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IContentPresenter;
  projectRepository: IProjectRepository;
};

/**
 * Creates the `walde content delete <contentId>` command: soft-deletes the
 * content (the record and its versions are kept), which `walde content
 * restore <contentId>` brings back.
 */
export function createContentDeleteCommand(deps: ContentDeleteDependencies): Command {
  const command = new Command('delete');

  command
    .description('Soft-delete a content item (bring it back with walde content restore)')
    .argument('<contentId>', 'Content identifier to delete')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to deploy to (default: prod)')
    .option('--no-cache-invalidation', 'Skip automatic CloudFront cache invalidation after deletion')
    .action(async (contentId: string, options: { siteId?: string; target?: string; cacheInvalidation?: boolean }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const commandContentDelete = new CommandContentDelete(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader
        );

        await commandContentDelete.execute({
          contentId,
          siteId: options.siteId,
          target: options.target,
          noCacheInvalidation: options.cacheInvalidation === false
        });
      });
    });

  return command;
}
