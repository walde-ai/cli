import { resolveDeployProject } from '@/cli/domain/interactors/deploy-project-context';
import type { IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';

import {
  GitHubCommandDependencies,
  GitHubCommandFailure,
  RunGitHubSyncStep,
  notConnectedOr,
  requireConnection,
} from './github-command-context';

export interface CommandGitHubReplaceOptions {
  readonly project?: string;
  /** Skips the branch name confirmation. */
  readonly confirm?: boolean;
}

/**
 * `walde github replace`: makes the branch on GitHub match Walde's `main`,
 * losing what is only on GitHub. Asks for the branch name unless
 * `--confirm`, then waits for the replace to end.
 */
export class CommandGitHubReplace {
  constructor(
    private readonly deps: GitHubCommandDependencies,
    private readonly presenter: IGitHubPresenter,
  ) {}

  async execute(options: CommandGitHubReplaceOptions): Promise<void> {
    const context = await resolveDeployProject(this.deps, options.project);
    const connection = await requireConnection(context);
    if (options.confirm !== true) {
      this.presenter.presentReplaceWarning(connection.branch);
      const typed = (await this.presenter.askBranchConfirmation()).trim();
      if (typed !== connection.branch) {
        throw new GitHubCommandFailure({ kind: 'name-mismatch' });
      }
    }
    const started = await context.walde.project({ id: context.projectId }).github().replaceBranch().resolve();
    if (started.isErr()) {
      throw notConnectedOr(started.unwrapErr(), context);
    }
    await new RunGitHubSyncStep(this.deps.clock, this.presenter).execute({ context, step: { kind: 'replace' } });
  }
}
