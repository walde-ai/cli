import { MakeWaldeAdmin, CredentialsProvider } from '@walde.ai/sdk';

import { IAssetPresenter } from '@/cli/domain/ports/presenters/i-asset-presenter';
import { WorkspaceConfigRepo, ProjectWorkspaceConfig } from '@walde.ai/sdk';
import { ResolveTarget } from './resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { UserError } from '@/cli/domain/exceptions';
import { describeError } from '@/cli/domain/utils/describe-error';

/**
 * Command interactor for `walde asset delete <key>`. A key the asset manifest
 * does not hold is a no-op that says so; otherwise removes the asset and
 * its manifest entry (the platform deletes the underlying object), then
 * invalidates the site's cache unless suppressed.
 */
export class CommandAssetDelete {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IAssetPresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute(options: { key: string; siteId?: string; target?: string; confirm?: boolean; noCacheInvalidation?: boolean }): Promise<void> {
    if (options.key.includes('..') || options.key.startsWith('/')) {
      throw new UserError('Asset key must not contain ".." or start with "/"');
    }

    let workspaceConfig: ProjectWorkspaceConfig | undefined;

    if (!options.siteId) {
      const found = await this.workspaceConfigRepo.findWorkspace();
      if (!found) {
        throw new UserError('No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.');
      }
      workspaceConfig = found;
    }

    const { siteId } = await this.resolveTarget.execute({
      siteIdOption: options.siteId,
      targetOption: options.target,
      workspaceConfig
    });

    const config = await this.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      endpoint: config.settings.endpoint,
      clientId: config.settings.clientId,
      region: config.settings.region,
      s3ClientFactory: config.s3ClientFactory
    });

    // The delete event succeeds for a key the manifest does not hold, so the
    // manifest is read first: deleting a missing asset is a no-op (exit 0)
    // that says so. A failed read is left to the delete request.
    const manifest = await walde.site({ id: siteId }).assets().resolve().catch(() => undefined);
    if (manifest !== undefined && manifest.isOk()
      && !manifest.value.entries.some((entry) => entry.key === options.key)) {
      this.presenter.showNothingToDelete(options.key);
      return;
    }

    const confirmed = options.confirm || await this.presenter.requestDeleteConfirmation(options.key);
    if (!confirmed) {
      this.presenter.presentDeletionCancelled();
      return;
    }

    const result = await walde.site({ id: siteId }).asset({ key: options.key }).delete().resolve();
    if (result.isErr()) {
      this.presenter.showError(describeError(result.unwrapErr()));
      return;
    }

    this.presenter.showDeleted(options.key);

    if (!options.noCacheInvalidation) {
      const invalidationResult = await walde.site({ id: siteId }).invalidateCache().resolve();
      if (invalidationResult.isErr()) {
        this.presenter.showWarning(`Cache invalidation failed: ${invalidationResult.unwrapErr().message}`);
      }
    }
  }
}
