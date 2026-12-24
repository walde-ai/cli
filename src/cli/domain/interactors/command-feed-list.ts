import type { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IFeedPresenter } from '@/cli/domain/ports/presenters/i-feed-presenter';
import { resolveStoreCommandContext } from './store-command-context';

/** What `walde feed list` needs to reach a site. */
export interface FeedListDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly presenter: IFeedPresenter;
  readonly workspaceConfigRepo: WorkspaceConfigRepo;
  readonly resolveTarget: ResolveTarget;
  readonly configLoader: ILoadConfig;
}

export interface CommandFeedListOptions {
  siteId?: string;
  target?: string;
}

/** `walde feed list`: the feeds of a deployed site, from its registry. */
export class CommandFeedList {
  constructor(private readonly dependencies: FeedListDependencies) {}

  async execute(options: CommandFeedListOptions): Promise<void> {
    const { presenter, ...context } = this.dependencies;
    const { siteId, walde } = await resolveStoreCommandContext({ ...context, siteId: options.siteId, target: options.target });
    const listed = await walde.site({ id: siteId }).feeds().list().resolve();
    if (listed.isErr()) {
      presenter.presentError(listed.unwrapErr());
      return;
    }
    presenter.presentFeeds(listed.unwrap());
  }
}
