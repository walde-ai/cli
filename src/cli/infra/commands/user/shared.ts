import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo, WaldeError } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ResolveUserPoolTarget } from '@/cli/domain/interactors/resolve-user-pool-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IUserAccountsPresenter } from '@/cli/domain/ports/presenters/i-user-accounts-presenter';
import type { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { Runtime } from '@/cli/infra/runtime';

export interface UserCommandDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly configLoader: ILoadConfig;
  readonly projectRepository: IProjectRepository;
  readonly presenter: IUserPresenter;
}

export interface UserTargetFlags {
  readonly pool?: string;
  readonly siteId?: string;
  readonly target?: string;
  readonly local?: boolean;
  readonly targetPath?: string;
}

export function withUserTargetOptions(command: Command): Command {
  return command
    .option('--pool <name>', 'User pool name (defaults to the site or workspace default pool)')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .option('--local', 'Act on local user pools in dev/cloud/.walde/user-pools without login', false)
    .option('--target-path <path>', 'Project root path for --local (defaults to nearest workspace root)');
}

export function buildUserPoolTargetResolver(deps: UserCommandDependencies): ResolveUserPoolTarget {
  return new ResolveUserPoolTarget({
    credentialsProvider: deps.credentialsProvider,
    workspaceConfigRepo: new FileWorkspaceConfigRepo(),
    resolveTarget: new ResolveTarget(deps.projectRepository),
    configLoader: deps.configLoader,
  });
}

export function collectRepeatable(value: string, previous: string[]): string[] {
  return [...previous, value];
}

/** The options of `walde user link`, `accounts` and `unlink` beside those of the pool. */
export interface UserAccountsFlags extends UserTargetFlags {
  readonly email?: string;
  readonly id?: string;
  readonly json: boolean;
}

export function withUserAccountsOptions(command: Command): Command {
  return withUserTargetOptions(command)
    .option('--email <email>', 'Email address of the user')
    .option('--id <id>', 'User id (sub) of the user')
    .option('--json', 'Print the answer of the API as JSON', false);
}

/** A user error or an SDK error prints `Error: <sentence>` and exits 1; anything else goes to the runtime. */
export async function runUserAccounts(run: (presenter: IUserAccountsPresenter) => Promise<void>): Promise<void> {
  const presenter = PresenterFactory.createUserAccountsPresenter();
  await new Runtime().run(async () => {
    try {
      await run(presenter);
    } catch (error) {
      if (!(error instanceof UserError || error instanceof WaldeError)) {
        throw error;
      }
      presenter.presentError(error);
    }
  });
}
