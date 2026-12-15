import { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import {
  resolveEnvCommandContext,
  waitForEnvReadyOrThrow,
} from '@/cli/domain/interactors/env-command-context';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IEnvPresenter } from '@/cli/domain/ports/presenters/i-env-presenter';

export interface CommandEnvRotateKeyOptions {
  confirm?: boolean;
  siteId?: string;
  target?: string;
  wait?: number;
}

export class CommandEnvRotateKey {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
    private readonly presenter: IEnvPresenter,
  ) {}

  async execute(options: CommandEnvRotateKeyOptions): Promise<void> {
    const { siteId, walde } = await resolveEnvCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });

    if (!options.confirm) {
      const accepted = await this.presenter.confirmRotateKey();
      if (!accepted) {
        this.presenter.presentCancelled('Key rotation cancelled.');
        return;
      }
    }

    const result = await walde.site({ id: siteId }).environment().rotateKey().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }

    this.presenter.presentKeyRotated();

    if (options.wait !== undefined) {
      await waitForEnvReadyOrThrow(walde, siteId, options.wait);
      this.presenter.presentApplied();
    }
  }
}
