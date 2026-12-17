import { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { buildChain, resolveCloudDeploySite } from '@/cli/domain/interactors/cloud-deploy-site';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudDeployPresenter } from '@/cli/domain/ports/presenters/i-cloud-deploy-presenter';

/** How many deploys `walde cloud deploy list` prints without `--limit`. */
export const CLOUD_DEPLOY_LIST_DEFAULT_LIMIT = 10;

export interface CommandCloudDeployListOptions {
  readonly siteId?: string;
  readonly target?: string;
  /** The raw `--limit`; absent means 10. */
  readonly limit?: string;
}

/**
 * `walde cloud deploy list [--limit <n>]`: the latest cloud code deploys of
 * the site, newest first. The state is never an error: a read that succeeds
 * exits 0 whatever it shows.
 */
export class CommandCloudDeployList {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
    private readonly presenter: ICloudDeployPresenter,
  ) {}

  async execute(options: CommandCloudDeployListOptions): Promise<void> {
    const limit = options.limit === undefined ? CLOUD_DEPLOY_LIST_DEFAULT_LIMIT : Number(options.limit.trim() === '' ? Number.NaN : options.limit);
    const site = await resolveCloudDeploySite({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
    }, options);
    const listed = await buildChain(() => site.walde.site({ id: site.siteId }).deploys().list({ limit })).resolve();
    if (listed.isErr()) {
      throw new UserError(listed.unwrapErr().message);
    }
    this.presenter.presentList(site.siteLabel, listed.unwrap());
  }
}
