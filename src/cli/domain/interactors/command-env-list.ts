import { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import {
  readSiteEnvironmentOrThrow,
  resolveEnvCommandContext,
} from '@/cli/domain/interactors/env-command-context';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IEnvPresenter } from '@/cli/domain/ports/presenters/i-env-presenter';

export interface CommandEnvListOptions {
  siteId?: string;
  target?: string;
}

export class CommandEnvList {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
    private readonly presenter: IEnvPresenter,
  ) {}

  async execute(options: CommandEnvListOptions): Promise<void> {
    const { siteId, siteLabel, walde } = await resolveEnvCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });

    const environment = await readSiteEnvironmentOrThrow(walde, siteId);
    this.presenter.presentList(environment, siteLabel);
  }
}
