import { FileWorkspaceConfigRepo, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { DeployProjectDependencies } from '@/cli/domain/interactors/deploy-project-context';
import type { IDeployPresenter } from '@/cli/domain/ports/presenters/i-deploy-presenter';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { Runtime } from '@/cli/infra/runtime';

import type { DeployCommandDependencies } from './index';

/**
 * Runs a `walde deploy` interactor: a user error or an SDK error prints
 * `Error: <message>` and exits 1; anything else goes to the runtime.
 */
export async function runDeployCommand(
  deps: DeployCommandDependencies,
  run: (projectDeps: DeployProjectDependencies, presenter: IDeployPresenter) => Promise<void>,
): Promise<void> {
  const presenter = PresenterFactory.createDeployPresenter();
  await new Runtime().run(async () => {
    try {
      await run({
        credentialsProvider: deps.credentialsProvider,
        configLoader: deps.configLoader,
        workspaceLookup: new FileWorkspaceConfigRepo(),
      }, presenter);
    } catch (error) {
      if (error instanceof UserError || error instanceof WaldeError) {
        presenter.presentError(error);
        return;
      }
      throw error;
    }
  });
}
