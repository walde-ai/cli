import type { SiteVersion } from '@walde.ai/sdk';

import type { CaseTargetOptions, SiteCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { ICloudVersionPresenter } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';

import { answerOf, type CaseCommand } from './case/case-command';
import { readAllPages } from './read-all-pages';

export interface CommandCloudVersionListOptions extends CaseTargetOptions {
  /** A task or an agent. Without it, all of them. */
  readonly name?: string;
  readonly blocked: boolean;
  readonly json: boolean;
}

/** `walde cloud version list`: the versions that a workflow step can run, or only the blocked ones. */
export class CommandCloudVersionList {
  constructor(private readonly command: CaseCommand<SiteCaseTarget>, private readonly presenter: ICloudVersionPresenter) {}

  async execute({ name, blocked, json, ...options }: CommandCloudVersionListOptions): Promise<void> {
    const filters = { ...(name === undefined ? {} : { name }), ...(blocked ? { blocked: true as const } : {}) };
    await this.command.onSite(options, async (target) => {
      const items = await readAllPages<SiteVersion>((cursor) => answerOf(target.versions().list({ ...filters, cursor })));
      if (json) {
        this.presenter.presentJson({ items });
        return;
      }
      this.presenter.presentVersions(items);
    });
  }
}
