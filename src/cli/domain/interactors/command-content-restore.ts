import { MakeWaldeAdmin, CredentialsProvider } from '@walde.ai/sdk';

import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';
import { WorkspaceConfigRepo, ProjectWorkspaceConfig } from '@walde.ai/sdk';
import { ResolveTarget } from './resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { UserError } from '@/cli/domain/exceptions';

export interface ContentRestoreOptions {
  contentId: string;
  siteId?: string;
  target?: string;
  noCacheInvalidation?: boolean;
}

/**
 * Command interactor for `walde content restore <contentId>`. The inverse
 * of the delete command: the soft-deleted post goes back to the published
 * state and the latest version of every locale is rendered again, so the
 * post returns to the site and every listing. The site resolves the way
 * the publish command resolves it (`--site-id`, else the workspace
 * project's stage), and the site's cache is invalidated after a successful
 * restore unless `--no-cache-invalidation` is set. The repository rejects
 * an unknown or foreign id with the server's error, which propagates
 * untouched to the command runtime — nothing is invalidated then.
 */
export class CommandContentRestore {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IContentPresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute(options: ContentRestoreOptions): Promise<void> {
    const contentId = options.contentId.trim();
    if (contentId === '') {
      throw new UserError('Content ID is required: walde content restore <contentId>.');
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

    const restored = await walde.contentRepo.restore(siteId, { contentId });

    this.presenter.showRestored({
      id: restored.id,
      name: restored.name,
      key: restored.key,
      state: restored.state
    });

    if (!options.noCacheInvalidation) {
      const invalidationResult = await walde.site({ id: siteId }).invalidateCache().resolve();
      if (invalidationResult.isErr()) {
        this.presenter.showWarning(`Cache invalidation failed: ${invalidationResult.unwrapErr().message}`);
      }
    }
  }
}
