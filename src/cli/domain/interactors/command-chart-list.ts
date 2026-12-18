import type { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IChartPresenter } from '@/cli/domain/ports/presenters/i-chart-presenter';
import { resolveStoreCommandContext } from './store-command-context';

export interface CommandChartListOptions {
  siteId?: string;
  target?: string;
}

/** `walde chart list`: the site's charts of accounts and their termination protection. */
export class CommandChartList {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IChartPresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
  ) {}

  async execute(options: CommandChartListOptions): Promise<void> {
    const { siteId, walde } = await resolveStoreCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });
    const result = await walde.site({ id: siteId }).charts().list().resolve();
    if (result.isErr()) {
      this.presenter.presentError(result.unwrapErr().message);
      return;
    }
    this.presenter.presentCharts(result.unwrap());
  }
}
