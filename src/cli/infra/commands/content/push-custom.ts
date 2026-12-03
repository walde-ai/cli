import { Command } from 'commander';
import { isLocale, CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';
import { CommandContentPushCustom } from '@/cli/domain/interactors/command-content-push-custom';
import { ResolveTarget, IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';
import { UserError } from '@/cli/domain/exceptions';

export type ContentPushCustomDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IContentPresenter;
  projectRepository: IProjectRepository;
};

/**
 * Creates the `walde content push-custom <file>` command: publishes one
 * custom-format post with typed field values from a JSON file. `--locale`
 * is required and validated against the SDK catalogue before any network
 * call — a deliberate divergence from the sibling commands' site-language
 * resolution, since a typed document states the language of its version.
 */
export function createContentPushCustomCommand(deps: ContentPushCustomDependencies): Command {
  const command = new Command('push-custom');

  command
    .description('Publish one custom-format post with typed field values from a JSON file (formatId, key, name, fields)')
    .argument('<file>', 'Path to the JSON document carrying formatId, key, name, and fields')
    .requiredOption('--locale <code>', 'Locale of the published version (e.g. it-it)')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to deploy to (default: prod)')
    .option('--no-cache-invalidation', 'Skip automatic CloudFront cache invalidation after publish')
    .action(async (file: string, options: { locale: string; siteId?: string; target?: string; cacheInvalidation?: boolean }) => {
      // The flag is validated before any network call, as `publish` does.
      if (!isLocale(options.locale)) {
        throw new UserError(`--locale must be one of the supported locale codes (for example it-it), but '${options.locale}' is not.`);
      }

      const runtime = new Runtime();
      await runtime.run(async () => {
        const commandContentPushCustom = new CommandContentPushCustom(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader
        );

        await commandContentPushCustom.execute({
          filePath: file,
          siteId: options.siteId,
          target: options.target,
          locale: options.locale,
          noCacheInvalidation: options.cacheInvalidation === false
        });
      });
    });

  return command;
}
