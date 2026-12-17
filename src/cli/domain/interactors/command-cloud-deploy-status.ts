import { CloudDeployStatus, CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { resolveCloudDeploySite } from '@/cli/domain/interactors/cloud-deploy-site';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudDeployPresenter } from '@/cli/domain/ports/presenters/i-cloud-deploy-presenter';

export const NO_CLOUD_DEPLOYS_MESSAGE = 'This site has no cloud code deploys yet.';
export const CLOUD_DEPLOY_STATUS_UNSUPPORTED_MESSAGE = 'This platform version cannot report the outcome of a cloud code deploy.';

export interface CommandCloudDeployStatusOptions {
  readonly siteId?: string;
  readonly target?: string;
  /** The deploy to read; the latest one when absent. */
  readonly deployId?: string;
}

/**
 * `walde cloud deploy status [<deploy-id>]`: one deploy of the site, the
 * latest one without an id. The state is never an error: a read that
 * succeeds exits 0 whatever it shows.
 */
export class CommandCloudDeployStatus {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
    private readonly presenter: ICloudDeployPresenter,
  ) {}

  async execute(options: CommandCloudDeployStatusOptions): Promise<void> {
    const site = await resolveCloudDeploySite({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
    }, options);
    let deploy: CloudDeployStatus;
    if (options.deployId !== undefined) {
      const read = await site.walde.site({ id: site.siteId }).deploy({ deployId: options.deployId }).status().resolve();
      if (read.isErr()) {
        throw new UserError(read.unwrapErr().message);
      }
      deploy = read.unwrap();
    } else {
      const listed = await site.walde.site({ id: site.siteId }).deploys().list({ limit: 1 }).resolve();
      if (listed.isErr()) {
        throw new UserError(listed.unwrapErr().message);
      }
      const latest = listed.unwrap()[0];
      if (latest === undefined) {
        throw new UserError(NO_CLOUD_DEPLOYS_MESSAGE);
      }
      deploy = latest;
    }
    if (deploy.state === 'unconfirmed') {
      throw new UserError(CLOUD_DEPLOY_STATUS_UNSUPPORTED_MESSAGE);
    }
    this.presenter.presentStatus(site.siteLabel, deploy);
  }
}
