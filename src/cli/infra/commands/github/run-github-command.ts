import { FileWorkspaceConfigRepo, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { GitHubCommandDependencies, GitHubCommandFailure } from '@/cli/domain/interactors/github/github-command-context';
import type { IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { Runtime } from '@/cli/infra/runtime';

import type { GitHubCommandGroupDependencies } from './index';

/**
 * Runs a `walde github` interactor: a failure the presenter words, a user
 * error, or an SDK error prints `Error: <sentence>` and exits 1; anything
 * else goes to the runtime.
 */
export async function runGitHubCommand(
  deps: GitHubCommandGroupDependencies,
  run: (commandDeps: GitHubCommandDependencies, presenter: IGitHubPresenter) => Promise<void>,
): Promise<void> {
  const presenter = PresenterFactory.createGitHubPresenter();
  await new Runtime().run(async () => {
    try {
      await run({
        credentialsProvider: deps.credentialsProvider,
        configLoader: deps.configLoader,
        workspaceLookup: new FileWorkspaceConfigRepo(),
        clock: deps.clock,
      }, presenter);
    } catch (error) {
      if (error instanceof GitHubCommandFailure) {
        presenter.presentFailure(error.failure);
        return;
      }
      if (error instanceof UserError || error instanceof WaldeError) {
        presenter.presentError(error);
        return;
      }
      throw error;
    }
  });
}
