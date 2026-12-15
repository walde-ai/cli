import type { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IStorePresenter } from '@/cli/domain/ports/presenters/i-store-presenter';
import { resolveStoreCommandContext } from './store-command-context';

export interface CommandStoreListOptions {
  siteId?: string;
  target?: string;
}

export class CommandStoreList {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IStorePresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
  ) {}

  async execute(options: CommandStoreListOptions): Promise<void> {
    const { siteId, walde } = await resolveStoreCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });

    const result = await walde.site({ id: siteId }).stores().list().resolve();
    if (result.isErr()) {
      this.presenter.presentError(result.unwrapErr());
      return;
    }

    this.presenter.presentStores(result.unwrap());
  }
}
