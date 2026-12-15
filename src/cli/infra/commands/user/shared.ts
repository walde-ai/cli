import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ResolveUserPoolTarget } from '@/cli/domain/interactors/resolve-user-pool-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';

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
