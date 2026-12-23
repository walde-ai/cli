import { resolveDeployProject } from '@/cli/domain/interactors/deploy-project-context';
import type { IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';

import { GitHubCommandDependencies, RunGitHubSyncStep, notConnectedOr } from './github-command-context';

export interface CommandGitHubSyncOptions {
  readonly project?: string;
}

/**
 * `walde github sync`: the hub's Try again. Starts a sync of both sides and
 * waits for it to end.
 */
export class CommandGitHubSync {
  constructor(
    private readonly deps: GitHubCommandDependencies,
    private readonly presenter: IGitHubPresenter,
  ) {}

  async execute(options: CommandGitHubSyncOptions): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const started = await context.walde.project({ id: context.projectId }).github().sync().resolve();
    if (started.isErr()) {
      throw notConnectedOr(started.unwrapErr(), context);
    }
    await new RunGitHubSyncStep(this.deps.clock, this.presenter)
      .execute({ context, step: { kind: 'sync', branch: started.unwrap().branch } });
  }
}
