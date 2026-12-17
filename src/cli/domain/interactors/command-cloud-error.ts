import { TASK_ERROR_ID_PATTERN, type CredentialsProvider, type WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudErrorPresenter } from '@/cli/domain/ports/presenters/i-cloud-error-presenter';
import { resolveStoreCommandContext } from './store-command-context';

/** The window the Walde API searches; the customer lookup takes no other. */
const LOOKBACK_DAYS = 30;

export interface CommandCloudErrorOptions {
  errorId: string;
  siteId?: string;
  target?: string;
  json?: boolean;
}

/**
 * `walde cloud error <errorId>`: looks up the failure behind a cloud-code
 * error id on a site of the caller's tenant. The id is checked before any
 * request; the site resolves as the store commands resolve it.
 */
export class CommandCloudError {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: ICloudErrorPresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
  ) {}

  async execute(options: CommandCloudErrorOptions): Promise<void> {
    if (!TASK_ERROR_ID_PATTERN.test(options.errorId)) {
      throw new UserError('errorId must be 1 to 128 characters of letters, digits, and + / = _ . : -');
    }

    const { siteId, walde } = await resolveStoreCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });

    const result = await walde.site({ id: siteId }).taskErrors().find({ errorId: options.errorId }).resolve();
    if (result.isErr()) {
      this.presenter.presentError(result.unwrapErr());
      return;
    }

    const found = result.unwrap();
    if (found.isNone()) {
      this.presenter.presentNotFound({ siteId, errorId: options.errorId, lookbackDays: LOOKBACK_DAYS });
      return;
    }
    this.presenter.presentTaskError(found.value, { json: options.json === true });
  }
}
