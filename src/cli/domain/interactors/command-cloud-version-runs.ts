import type { BlockedExecution } from '@walde.ai/sdk';

import { parseVersionArgument } from '@/cli/domain/entities/cloud-version/version-argument';
import type { CaseTargetOptions, SiteCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { ICloudVersionPresenter } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';

import { answerOf, type CaseCommand } from './case/case-command';
import { readAllPages } from './read-all-pages';

export interface CommandCloudVersionRunsOptions extends CaseTargetOptions {
  readonly version: string;
  readonly json: boolean;
}

/** `walde cloud version runs`: the runs that wait because of a version, also after it was unblocked. */
export class CommandCloudVersionRuns {
  constructor(private readonly command: CaseCommand<SiteCaseTarget>, private readonly presenter: ICloudVersionPresenter) {}

  async execute({ version: named, json, ...options }: CommandCloudVersionRunsOptions): Promise<void> {
    const version = parseVersionArgument(named);
    await this.command.onSite(options, async (target) => {
      const runs = await readAllPages<BlockedExecution>((cursor) => answerOf(target.cases().blocked({ version, cursor })));
      if (json) {
        this.presenter.presentJson({ items: runs });
        return;
      }
      this.presenter.presentPausedRuns({ version, runs });
    });
  }
}
