import type { Command } from 'commander';

import { FileWorkspaceConfigRepo, LOCAL_DEV_SERVER_PORT, type CredentialsProvider } from '@walde.ai/sdk';

import { CaseCommand } from '@/cli/domain/interactors/case/case-command';
import { ResolveCaseTarget } from '@/cli/domain/interactors/case/resolve-case-target';
import { ResolveSiteCaseTarget } from '@/cli/domain/interactors/case/resolve-site-case-target';
import { ResolveTarget, type IProjectRepository } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { CaseTargetOptions, SiteCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';
import { createLocalCaseTargets } from '@/cli/infra/factories/local-case-targets-factory';
import { parsePort } from '../parse-port';
import { Runtime } from '@/cli/infra/runtime';

export interface CaseCommandGroupDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly configLoader: ILoadConfig;
  readonly projectRepository: IProjectRepository;
  readonly presenter: ICasePresenter;
  readonly clock: IWaitClock;
}

/** Where the cases of a command are: the options that every command of the group has. */
export type CaseTargetFlags = CaseTargetOptions;

/** The options that name a deployed site. */
export function withSiteTargetOptions(command: Command): Command {
  return command
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)');
}

/** The options of a command that also works on the cases of `walde dev`. */
export function withCaseTargetOptions(command: Command): Command {
  return withSiteTargetOptions(command)
    .option('--local', 'Act on the local cases of walde dev, without login')
    .option('--target-path <dir>', 'With --local, the project directory (default: the nearest one)')
    .option('--port <port>', `With --local, the port of walde dev (default: ${LOCAL_DEV_SERVER_PORT})`, parsePort);
}

/** What finding a site and telling a refusal take. The commands on the versions of a site have a presenter of their own. */
export type SiteCommandFlowDependencies = Omit<CaseCommandGroupDependencies, 'presenter' | 'clock'> & {
  readonly presenter: Pick<ICasePresenter, 'presentFailure'>;
};

/** The way of a command that works on deployed sites only. */
export function createSiteCommandFlow({ presenter, ...dependencies }: SiteCommandFlowDependencies): CaseCommand<SiteCaseTarget> {
  return new CaseCommand({ targets: siteTargetsOf(dependencies), presenter });
}

export function createCaseCommandFlow({ presenter, clock, ...dependencies }: CaseCommandGroupDependencies): CaseCommand {
  return new CaseCommand({ targets: new ResolveCaseTarget({ site: siteTargetsOf(dependencies), local: createLocalCaseTargets(clock) }), presenter });
}

function siteTargetsOf({ credentialsProvider, configLoader, projectRepository }: Omit<SiteCommandFlowDependencies, 'presenter'>): ResolveSiteCaseTarget {
  return new ResolveSiteCaseTarget({
    credentialsProvider,
    configLoader,
    workspaceConfigRepo: new FileWorkspaceConfigRepo(),
    resolveTarget: new ResolveTarget(projectRepository),
  });
}

export async function runCaseCommand(action: () => Promise<void>): Promise<void> {
  await new Runtime().run(action);
}

/** Collects the values of an option that can be repeated. */
export function collect(value: string, previous: readonly string[]): readonly string[] {
  return [...previous, value];
}
