import type { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IStorePresenter } from '@/cli/domain/ports/presenters/i-store-presenter';
import { findStoreSummary, resolveStoreCommandContext } from './store-command-context';

const DEFAULT_SCAN_LIMIT = 50;

export interface CommandStoreScanOptions {
  storeName: string;
  limit?: number;
  cursor?: string;
  search?: string;
  json?: boolean;
  siteId?: string;
  target?: string;
}

export class CommandStoreScan {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IStorePresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
  ) {}

  async execute(options: CommandStoreScanOptions): Promise<void> {
    const limitSpecified = options.limit !== undefined;
    const limit = options.limit ?? DEFAULT_SCAN_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new UserError('--limit must be an integer from 1 to 100.');
    }

    const { siteId, walde } = await resolveStoreCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });

    const lookup = await findStoreSummary({ walde, siteId, storeName: options.storeName });
    if (lookup.kind === 'error') {
      this.presenter.presentError(lookup.message);
      return;
    }
    if (lookup.kind === 'not-found') {
      this.presenter.presentStoreNotFound(options.storeName);
      return;
    }

    const search = options.search ?? '';
    const cursor = options.cursor ?? '';

    const result = await walde
      .site({ id: siteId })
      .stores()
      .store({ name: options.storeName })
      .scan()
      .limit(limit)
      .cursor(cursor)
      .search(search)
      .resolve();

    if (result.isErr()) {
      const errorMessage = result.unwrapErr();
      if (errorMessage.startsWith('store/not-found:')) {
        this.presenter.presentStoreNotFound(options.storeName);
        return;
      }
      this.presenter.presentError(errorMessage);
      return;
    }

    this.presenter.presentScanPage({
      storeName: options.storeName,
      partitionKey: lookup.store.partitionKey,
      page: result.unwrap(),
      limit,
      limitSpecified,
      search,
      json: options.json === true,
    });
  }
}
