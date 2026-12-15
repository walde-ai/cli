import { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import {
  readSiteEnvironmentOrThrow,
  resolveEnvCommandContext,
  undeclaredEntryError,
  waitForEnvReadyOrThrow,
} from '@/cli/domain/interactors/env-command-context';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IEnvPresenter } from '@/cli/domain/ports/presenters/i-env-presenter';

export interface CommandEnvDeleteOptions {
  name: string;
  confirm?: boolean;
  siteId?: string;
  target?: string;
  wait?: number;
}

export class CommandEnvDelete {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
    private readonly presenter: IEnvPresenter,
  ) {}

  async execute(options: CommandEnvDeleteOptions): Promise<void> {
    const { siteId, walde } = await resolveEnvCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });

    const environment = await readSiteEnvironmentOrThrow(walde, siteId);
    const entry = environment.entries.find((item) => item.name === options.name);
    if (entry === undefined) {
      throw undeclaredEntryError(options.name);
    }

    if (!options.confirm) {
      const accepted = await this.presenter.confirmDelete(options.name);
      if (!accepted) {
        this.presenter.presentCancelled('Deletion cancelled.');
        return;
      }
    }

    const envFuture = walde.site({ id: siteId }).environment();
    const deleteResult =
      entry.kind === 'secret'
        ? await envFuture.secret(options.name).delete().resolve()
        : await envFuture.variable(options.name).delete().resolve();

    if (deleteResult.isErr()) {
      throw new UserError(deleteResult.unwrapErr());
    }

    this.presenter.presentDeleted(options.name);

    if (options.wait !== undefined) {
      await waitForEnvReadyOrThrow(walde, siteId, options.wait);
      this.presenter.presentApplied();
    }
  }
}
