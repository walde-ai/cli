import type { CloudDeployStatus, CloudDeploySummary } from '@walde.ai/sdk';

/** Output of `walde cloud deploy list` and `walde cloud deploy status`. */
export interface ICloudDeployPresenter {
  /** The site line, then one block per deploy, newest first. */
  presentList(siteLabel: string, deploys: readonly CloudDeploySummary[]): void;
  /** The site line, then the fields of one deploy. */
  presentStatus(siteLabel: string, deploy: CloudDeployStatus): void;
}
