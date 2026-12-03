import { Command } from 'commander';
import { isLocale, CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';
import { CommandPushAll } from '@/cli/domain/interactors/command-push-all';
import { ResolveTarget, IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { UserError } from '@/cli/domain/exceptions';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';

export type ContentPushAllDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IContentPresenter;
  projectRepository: IProjectRepository;
};

export function createPushAllCommand(deps: ContentPushAllDependencies): Command {
  const command = new Command('push-all');

  command
    .description('Push all content files from a folder')
    .argument('[folder]', 'Content folder path (required: the workspace declares no content folder)')
    .option('--site-id <siteId>', 'Site identifier (overrides workspace config)')
    .option('--target <stageName>', 'Project stage to deploy to (default: prod)')
    .option('--locale <code>', 'Locale of the published versions (e.g. it-it); defaults to the site\'s primary language, else en-us')
    .option('--no-cache-invalidation', 'Skip automatic CloudFront cache invalidation after push')
    .action(async (folder: string | undefined, options: { siteId?: string; target?: string; locale?: string; cacheInvalidation?: boolean } = {}) => {
      // The flag is validated before any network call.
      if (options.locale !== undefined && !isLocale(options.locale)) {
        throw new UserError(`--locale must be one of the supported locale codes (for example it-it), but '${options.locale}' is not.`);
      }
      await executeContentPushAll(deps, folder, {
        siteId: options.siteId,
        target: options.target,
        noCacheInvalidation: options.cacheInvalidation === false,
        locale: options.locale,
      });
    });

  return command;
}

async function executeContentPushAll(deps: ContentPushAllDependencies, folder: string | undefined, options: { siteId?: string; target?: string; noCacheInvalidation?: boolean; locale?: string } = {}): Promise<void> {
  if (folder === undefined) {
    throw new UserError('content push-all requires an explicit folder argument. The workspace no longer declares a content folder.');
  }
  const runtime = new Runtime();
  await runtime.run(async () => {
    const workspaceConfigRepo = new FileWorkspaceConfigRepo();
    const resolveTarget = new ResolveTarget(deps.projectRepository);
    let workspaceConfig;

    if (!options.siteId) {
      workspaceConfig = await workspaceConfigRepo.findWorkspace();
      if (!workspaceConfig) {
        throw new UserError('No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.');
      }
    }

    const { siteId } = await resolveTarget.execute({
      siteIdOption: options.siteId,
      targetOption: options.target,
      workspaceConfig: workspaceConfig ?? undefined
    });

    const commandPushAll = new CommandPushAll(deps.credentialsProvider, deps.presenter, deps.configLoader);
    await commandPushAll.execute({
      siteId,
      contentPath: folder,
      noCacheInvalidation: options.noCacheInvalidation,
      locale: options.locale,
    });
  });
}
