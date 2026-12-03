import { MakeWaldeAdmin, CredentialsProvider } from '@walde.ai/sdk';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ResolveContentLocale } from './resolve-content-locale';

export interface CommandContentPushOptions {
  siteId: string;
  filePath: string;
  noCacheInvalidation?: boolean;
  /** The `--locale` flag; absent, the site's primary language (else `en-us`) publishes. */
  locale?: string;
}

/**
 * Command interactor for content push operation
 */
export class CommandContentPush {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IContentPresenter,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute(options: CommandContentPushOptions): Promise<void> {
    this.presenter.startLoading(`Pushing ${options.filePath}...`);

    try {
      const config = await this.configLoader.execute();
      const walde = MakeWaldeAdmin({
        credentialsProvider: this.credentialsProvider,
        endpoint: config.settings.endpoint,
        clientId: config.settings.clientId,
        region: config.settings.region,
        s3ClientFactory: config.s3ClientFactory
      });

      // The flag, else the site's primary language, else the default; a
      // failed site read degrades to the default with a warning.
      const resolved = await new ResolveContentLocale(walde).execute({ flagLocale: options.locale, siteId: options.siteId });
      if (resolved.warning !== null) {
        this.presenter.showWarning(resolved.warning);
      }
      this.presenter.showPublishingLocale(resolved.locale, resolved.source);

      const result = await walde
        .site({ id: options.siteId })
        .setContentFromFile({ path: options.filePath, locale: resolved.locale })
        .resolve();

      this.presenter.stopLoading();

      if (result.isOk()) {
        this.presenter.showContentPushed(options.filePath);
      } else {
        const error = result.unwrapErr();
        throw error;
      }

      if (!options.noCacheInvalidation) {
        const invalidationResult = await walde.site({ id: options.siteId })
          .invalidateCache()
          .resolve();

        if (invalidationResult.isErr()) {
          this.presenter.showWarning(`Cache invalidation failed: ${invalidationResult.unwrapErr().message}`);
        } else {
          // Invalidation succeeded; no action needed
        }
      } else {
        // Cache invalidation skipped per --no-cache-invalidation flag
      }
    } catch (error) {
      this.presenter.stopLoading();
      throw error;
    }
  }
}
