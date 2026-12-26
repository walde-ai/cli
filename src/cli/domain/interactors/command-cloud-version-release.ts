import type { ReleaseBlockedParams, ReleasedExecution, SiteVersionRef } from '@walde.ai/sdk';

import { parseVersionArgument } from '@/cli/domain/entities/cloud-version/version-argument';
import type { SiteCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { ICloudVersionPresenter, ReleaseCount } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';
import { commandOnSite, type GivenPlace } from '@/cli/domain/utils/command-on-site';

import { answerOf, type CaseCommand } from './case/case-command';

export interface CommandCloudVersionReleaseOptions extends GivenPlace {
  readonly version: string;
  readonly move: boolean;
  readonly resume: boolean;
  /** Skips the question of a move. */
  readonly confirm: boolean;
}

interface Release {
  readonly target: SiteCaseTarget;
  readonly version: SiteVersionRef;
  readonly mode: ReleaseBlockedParams['mode'];
  readonly place: GivenPlace;
}

/** `walde cloud version release`: continues all runs that a version paused, and says why one stays paused. */
export class CommandCloudVersionRelease {
  constructor(private readonly command: CaseCommand<SiteCaseTarget>, private readonly presenter: ICloudVersionPresenter) {}

  async execute({ version: named, move, resume, confirm, ...place }: CommandCloudVersionReleaseOptions): Promise<void> {
    const version = parseVersionArgument(named);
    if (move === resume) {
      this.presenter.presentFailure({ message: 'Pass --move or --resume.', hint: null });
      return;
    }
    await this.command.onSite(place, async (target) => {
      if (move && !confirm && !(await this.presenter.requestMoveConfirmation(version))) {
        this.presenter.presentNoRunMoved();
        return;
      }
      this.presenter.presentReleaseCount({ version, ...await this.release({ target, version, mode: move ? 'move' : 'resume', place }) });
    });
  }

  /** Each answer is presented at once: the next one can take half a minute, or fail. */
  private async release({ target, version, mode, place }: Release): Promise<ReleaseCount> {
    const count = { continued: 0, held: 0 };
    let cursor = '';
    do {
      const { items, nextCursor } = await answerOf(target.cases().releaseBlocked({ version, mode, cursor }));
      for (const released of items) {
        this.presenter.presentReleasedRun({ released, moveCommand: moveCommandFor(released, place) });
        count[released.outcome === 'held' ? 'held' : 'continued'] += 1;
      }
      cursor = nextCursor;
    } while (cursor !== '');
    return count;
  }
}

function moveCommandFor({ case: { reference } }: ReleasedExecution, place: GivenPlace): string {
  return commandOnSite(['walde', 'case', 'move', String(reference), '--resume'], place);
}
