import { resolveDeployProject } from '@/cli/domain/interactors/deploy-project-context';
import type { IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';

import { GitHubCommandDependencies, reconnectUrlFor, unwrapGitHub } from './github-command-context';

export interface CommandGitHubStatusOptions {
  readonly project?: string;
  /** Prints the connection as JSON, `null` when not connected. */
  readonly json?: boolean;
}

/**
 * `walde github status`: the project's connection, or `Not connected`. A
 * connection Walde can no longer reach prints the install URL that
 * reconnects it. Exits 0 in every state.
 */
export class CommandGitHubStatus {
  constructor(
    private readonly deps: GitHubCommandDependencies,
    private readonly presenter: IGitHubPresenter,
  ) {}

  async execute(options: CommandGitHubStatusOptions): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const connection = unwrapGitHub(await context.walde.project({ id: context.projectId }).github().get().resolve());
    if (options.json === true) {
      this.presenter.presentStatusJson(connection);
      return;
    }
    this.presenter.presentStatus(connection, connection === null ? null : await reconnectUrlFor(context, connection));
  }
}
