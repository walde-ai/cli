import { MakeWaldeAdmin, CredentialsProvider } from '@walde.ai/sdk';

import { IAssetPresenter } from '@/cli/domain/ports/presenters/i-asset-presenter';
import { WorkspaceConfigRepo, ProjectWorkspaceConfig } from '@walde.ai/sdk';
import { ResolveTarget } from './resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { UserError } from '@/cli/domain/exceptions';

/**
 * Command interactor for `walde asset rename <oldKey> <newKey>`. Moves the
 * asset and preserves its bytes (the platform copies to the new key and
 * deletes the old object), then invalidates the site's cache unless
 * suppressed. No confirmation: a rename is non-destructive.
 */
export class CommandAssetRename {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IAssetPresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute(options: { oldKey: string; newKey: string; siteId?: string; target?: string; noCacheInvalidation?: boolean }): Promise<void> {
    for (const key of [options.oldKey, options.newKey]) {
      if (key.includes('..') || key.startsWith('/')) {
        throw new UserError(`Asset key '${key}' must not contain ".." or start with "/"`);
      }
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

    this.presenter.showStarting(options.oldKey);

    const result = await walde.site({ id: siteId })
      .asset({ key: options.oldKey })
      .rename({ to: options.newKey })
      .resolve();
    if (result.isErr()) {
      this.presenter.showError(result.unwrapErr().message);
      return;
    }

    this.presenter.showRenamed(options.oldKey, options.newKey);

    if (!options.noCacheInvalidation) {
      const invalidationResult = await walde.site({ id: siteId }).invalidateCache().resolve();
      if (invalidationResult.isErr()) {
        this.presenter.showWarning(`Cache invalidation failed: ${invalidationResult.unwrapErr().message}`);
      }
    }
  }
}
