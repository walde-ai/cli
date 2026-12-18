import type { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IStorePresenter } from '@/cli/domain/ports/presenters/i-store-presenter';
import { buildStoreItemKey, describeStoreItemKey, findStoreSummary, resolveStoreCommandContext } from './store-command-context';

export interface CommandStoreGetOptions {
  storeName: string;
  key: string;
  /** The sort key value; required exactly when the store has a sort key. */
  sortKey?: string;
  siteId?: string;
  target?: string;
}

export class CommandStoreGet {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IStorePresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
  ) {}

  async execute(options: CommandStoreGetOptions): Promise<void> {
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
    const itemKey = buildStoreItemKey({ store: lookup.store, key: options.key, sortKey: options.sortKey });
    const keyLabel = describeStoreItemKey(options.key, options.sortKey);

    const result = await walde
      .site({ id: siteId })
      .stores()
      .store({ name: options.storeName })
      .item(itemKey)
      .get()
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

    const found = result.unwrap();
    if (found.isNone()) {
      this.presenter.presentDocumentNotFound({
        storeName: options.storeName,
        partitionKey: lookup.store.sortKey ? `${lookup.store.partitionKey} / ${lookup.store.sortKey}` : lookup.store.partitionKey,
        key: keyLabel,
      });
      return;
    }

    this.presenter.presentDocument(found.value);
  }
}
