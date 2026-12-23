import { resolveDeployProject } from '@/cli/domain/interactors/deploy-project-context';
import type { IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';

import { GitHubCommandDependencies, notConnectedOr, requireConnection } from './github-command-context';

export interface CommandGitHubDisconnectOptions {
  readonly project?: string;
  /** Skips the confirmation. */
  readonly confirm?: boolean;
}

/**
 * `walde github disconnect`: stops syncing. Nothing is deleted on GitHub,
 * and the app stays installed for other projects. Asks first unless
 * `--confirm`; a declined prompt changes nothing and exits 0.
 */
export class CommandGitHubDisconnect {
  constructor(
    private readonly deps: GitHubCommandDependencies,
    private readonly presenter: IGitHubPresenter,
  ) {}

  async execute(options: CommandGitHubDisconnectOptions): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const connection = await requireConnection(context);
    if (options.confirm !== true && !(await this.presenter.confirmDisconnect(connection.repository.fullName))) {
      this.presenter.presentDisconnectCancelled();
      return;
    }
    const disconnected = await context.walde.project({ id: context.projectId }).github().disconnect().resolve();
    if (disconnected.isErr()) {
      throw notConnectedOr(disconnected.unwrapErr(), context);
    }
    this.presenter.presentDisconnected();
  }
}
