import { MakeWaldeAdmin, CredentialsProvider, SiteState } from '@walde.ai/sdk';
import { ISitePresenter } from '@/cli/domain/ports/presenters/i-site-presenter';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

/**
 * Command interactor for site delete operation.
 *
 * Treats a site that is already deleted as a no-op, otherwise requests deletion of the site
 * and, with `--wait`, polls until deletion completes, displaying a spinner
 * while resources are being torn down asynchronously.
 */
export class CommandSiteDelete {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: ISitePresenter,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute(siteId: string, options: { confirm?: boolean; waitSeconds?: number }): Promise<void> {
    try {
      const config = await this.configLoader.execute();
      const walde = MakeWaldeAdmin({
        credentialsProvider: this.credentialsProvider,
        endpoint: config.settings.endpoint,
        clientId: config.settings.clientId,
        region: config.settings.region,
        s3ClientFactory: config.s3ClientFactory
      });

      // Deleting a deleted site is a no-op: no prompt, no request, exit 0.
      // A failed read is left to the delete request, which reports it.
      const current = await walde.site({ id: siteId }).get().resolve().catch(() => undefined);
      if (current !== undefined && current.isOk() && current.unwrap().state === SiteState.DELETED) {
        this.presenter.presentAlreadyDeleted(siteId);
        return;
      }

      const confirmed = options.confirm || await this.presenter.requestDeleteConfirmation(siteId);

      if (!confirmed) {
        this.presenter.presentDeletionCancelled();
        return;
      }

      this.presenter.startLoading('Requesting site deletion...');

      const deleteFuture = walde.site({ id: siteId }).delete();
      const deleteResult = await deleteFuture.resolve();

      if (deleteResult.isErr()) {
        this.presenter.stopLoading();
        this.presenter.presentError(deleteResult.unwrapErr());
        return;
      }

      // The API answers a site already deleted as stored, without a new deletion.
      if (deleteResult.unwrap().state === SiteState.DELETED) {
        this.presenter.stopLoading();
        this.presenter.presentAlreadyDeleted(siteId);
        return;
      }

      if (options.waitSeconds === undefined) {
        this.presenter.stopLoading();
        this.presenter.presentDeletionRequested(siteId);
        return;
      }

      this.presenter.stopLoading();
      this.presenter.startLoading('Waiting for site deletion to complete...');

      const awaitResult = await deleteFuture.ready({ timeoutMs: options.waitSeconds * 1000 }).resolve();

      this.presenter.stopLoading();

      if (awaitResult.isOk()) {
        this.presenter.presentSiteDeleted();
      } else {
        this.presenter.presentError(awaitResult.unwrapErr());
      }
    } catch (error) {
      this.presenter.stopLoading();
      this.presenter.presentError(error instanceof Error ? error.message : 'Unknown error');
    }
  }
}
