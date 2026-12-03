import { Command } from 'commander';
import { isLocale, CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';
import { CommandContentPublish } from '@/cli/domain/interactors/command-content-publish';
import { ResolveTarget, IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';
import { UserError } from '@/cli/domain/exceptions';

export type ContentPublishDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IContentPresenter;
  projectRepository: IProjectRepository;
};

/**
 * Creates the `walde content publish` command: publishes one native post
 * inline. Exactly one of `--body` and `--body-file` is required;
 * `--metadata` is repeatable `name=value`.
 */
export function createContentPublishCommand(deps: ContentPublishDependencies): Command {
  const command = new Command('publish');

  command
    .description('Publish one content item inline as a native post')
    .requiredOption('--key <key>', 'Stable URL-safe content key (e.g. home/main)')
    .requiredOption('--name <name>', 'Human-readable content name')
    .option('--body <body>', 'The markdown body text (exactly one of --body or --body-file)')
    .option('--body-file <bodyFile>', 'Path to a file carrying the markdown body')
    .option('--metadata <metadata...>', 'Metadata entries as name=value (repeatable)')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to deploy to (default: prod)')
    .option('--locale <code>', 'Locale of the published version (e.g. it-it); defaults to the site\'s primary language, else en-us')
    .option('--no-cache-invalidation', 'Skip automatic CloudFront cache invalidation after publish')
    .action(async (options: { key: string; name: string; body?: string; bodyFile?: string; metadata?: string[]; siteId?: string; target?: string; locale?: string; cacheInvalidation?: boolean }) => {
      // The flag is validated before any network call.
      if (options.locale !== undefined && !isLocale(options.locale)) {
        throw new UserError(`--locale must be one of the supported locale codes (for example it-it), but '${options.locale}' is not.`);
      }
      const metadata: Record<string, string> = {};
      for (const entry of options.metadata ?? []) {
        const separatorIndex = entry.indexOf('=');
        if (separatorIndex <= 0) {
          throw new Error(`--metadata entries must be name=value, but '${entry}' is not.`);
        }
        metadata[entry.slice(0, separatorIndex)] = entry.slice(separatorIndex + 1);
      }

      const runtime = new Runtime();
      await runtime.run(async () => {
        const commandContentPublish = new CommandContentPublish(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader
        );

        await commandContentPublish.execute({
          key: options.key,
          name: options.name,
          body: options.body,
          bodyFile: options.bodyFile,
          metadata,
          siteId: options.siteId,
          target: options.target,
          locale: options.locale,
          noCacheInvalidation: options.cacheInvalidation === false
        });
      });
    });

  return command;
}
