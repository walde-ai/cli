import { nameOfVersion, parseVersionArgument } from '@/cli/domain/entities/cloud-version/version-argument';
import type { SiteCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { ICloudVersionPresenter } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';
import { commandOnSite, type GivenPlace } from '@/cli/domain/utils/command-on-site';

import { answerOf, type CaseCommand } from './case/case-command';

export interface CommandCloudVersionUnblockOptions extends GivenPlace {
  readonly version: string;
}

/** `walde cloud version unblock`: takes a block back. The runs that it paused stay paused. */
export class CommandCloudVersionUnblock {
  constructor(private readonly command: CaseCommand<SiteCaseTarget>, private readonly presenter: ICloudVersionPresenter) {}

  async execute({ version: named, ...place }: CommandCloudVersionUnblockOptions): Promise<void> {
    const version = parseVersionArgument(named);
    await this.command.onSite(place, async (target) => {
      const unblocked = await answerOf(target.versions().unblock(version));
      const resumeCommand = commandOnSite(['walde', 'cloud', 'version', 'release', nameOfVersion(version), '--resume'], place);
      this.presenter.presentUnblocked({ unblocked, resumeCommand });
    });
  }
}
