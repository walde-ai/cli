import { nameOfVersion, parseVersionArgument } from '@/cli/domain/entities/cloud-version/version-argument';
import type { SiteCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { ICloudVersionPresenter } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';
import { commandOnSite, type GivenPlace } from '@/cli/domain/utils/command-on-site';

import { answerOf, type CaseCommand } from './case/case-command';

export interface CommandCloudVersionBlockOptions extends GivenPlace {
  readonly version: string;
  readonly reason: string;
}

/** `walde cloud version block`: no workflow step starts on the version from now on. */
export class CommandCloudVersionBlock {
  constructor(private readonly command: CaseCommand<SiteCaseTarget>, private readonly presenter: ICloudVersionPresenter) {}

  async execute({ version: named, reason, ...place }: CommandCloudVersionBlockOptions): Promise<void> {
    const version = parseVersionArgument(named);
    await this.command.onSite(place, async (target) => {
      const blocked = await answerOf(target.versions().block({ ...version, reason }));
      this.presenter.presentBlocked({ blocked, runsCommand: commandOnSite(['walde', 'cloud', 'version', 'runs', nameOfVersion(version)], place) });
    });
  }
}
