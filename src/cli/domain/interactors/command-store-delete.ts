import type { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IStorePresenter } from '@/cli/domain/ports/presenters/i-store-presenter';
import { findStoreSummary, resolveStoreCommandContext } from './store-command-context';

export interface CommandStoreDeleteOptions {
  storeName: string;
  key: string;
  confirm?: boolean;
  siteId?: string;
  target?: string;
}

export class CommandStoreDelete {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IStorePresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
  ) {}

  async execute(options: CommandStoreDeleteOptions): Promise<void> {
    if (!options.key) {
      throw new UserError('--key must be a non-empty string.');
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

    const confirmed = options.confirm === true
      || (await this.presenter.requestDeleteConfirmation({
        storeName: options.storeName,
        keyValue: options.key,
      }));
    if (!confirmed) {
      this.presenter.presentDeletionCancelled();
      return;
    }

    const partitionKey = lookup.store.partitionKey;
    const result = await walde
      .site({ id: siteId })
      .stores()
      .store({ name: options.storeName })
      .item({ [partitionKey]: options.key })
      .delete()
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

    this.presenter.presentDocumentDeleted({
      storeName: options.storeName,
      keyValue: options.key,
    });
  }
}
