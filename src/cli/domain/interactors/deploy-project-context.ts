import { CredentialsProvider, MakeWaldeAdmin, unconfiguredRequiredEntriesOf, WaldeError } from '@walde.ai/sdk';
import type { UnconfiguredRequiredEntry } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { FormatWorkspaceLookup, ResolveFormatProject } from '@/cli/domain/interactors/format/resolve-format-project';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

export interface DeployProjectDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly configLoader: ILoadConfig;
  readonly workspaceLookup: FormatWorkspaceLookup;
}

/** The project a `walde deploy` command reads, with the admin client that reads it. */
export interface DeployProjectContext {
  readonly projectId: string;
  readonly projectName: string;
  /** The project's stage names, in the project's order. */
  readonly stageNames: readonly string[];
  readonly walde: ReturnType<typeof MakeWaldeAdmin>;
}

/**
 * Resolves the project of a `walde deploy` command as the format commands
 * do (`--project`, else the `walde.json` workspace) and reads it once for
 * its name and stages.
 */
export async function resolveDeployProject(deps: DeployProjectDependencies, projectOption: string | undefined): Promise<DeployProjectContext> {
  const projectId = await new ResolveFormatProject(deps.workspaceLookup).resolve(projectOption);
  const config = await deps.configLoader.execute();
  const walde = MakeWaldeAdmin({
    credentialsProvider: deps.credentialsProvider,
    endpoint: config.settings.endpoint,
    clientId: config.settings.clientId,
    region: config.settings.region,
    s3ClientFactory: config.s3ClientFactory,
  });
  const project = await walde.project({ id: projectId }).get().resolve();
  if (project.isErr()) {
    throw new UserError(project.unwrapErr());
  }
  const { name, stages } = project.unwrap();
  return { projectId, projectName: name, stageNames: stages.map((stage) => stage.name), walde };
}

/** Refuses a `--target` the project has no stage for, naming its stages. */
export function requireDeployStage(context: DeployProjectContext, stageName: string): string {
  if (!context.stageNames.includes(stageName)) {
    throw new UserError(`Project ${context.projectName} has no stage "${stageName}". Its stages: ${context.stageNames.join(', ')}.`);
  }
  return stageName;
}

/** Runs a chain builder, turning a `WaldeError` it throws (an invalid `limit` or id) into a `UserError`. */
export function buildDeployChain<T>(build: () => T): T {
  try {
    return build();
  } catch (error) {
    if (error instanceof WaldeError) {
      throw new UserError(error.message);
    }
    throw error;
  }
}

/** Parses `--limit`: absent means 20; anything else goes to the SDK's own check. */
export function parseDeployLimit(limit: string | undefined): number {
  if (limit === undefined) {
    return DEPLOY_LIST_DEFAULT_LIMIT;
  }
  return limit.trim() === '' ? Number.NaN : Number(limit);
}

/** How many rows `walde deploy list` prints without `--limit`. */
export const DEPLOY_LIST_DEFAULT_LIMIT = 20;

/** Whether a read failed because the stage has no completed deployment (`404 deploy/nothing-live`). */
export function isNothingLive(error: WaldeError): boolean {
  return error.message.startsWith('deploy/nothing-live');
}

/**
 * The required environment entries the site holds no value for, read once
 * from `site({ id }).environment().get()`. A read that fails (a member
 * without `home.environment.list`, a transient error) answers the empty
 * list: the warning must never fail a command whose deployment succeeded.
 */
export async function readUnconfiguredRequired(context: DeployProjectContext, siteId: string): Promise<readonly UnconfiguredRequiredEntry[]> {
  try {
    const environment = await context.walde.site({ id: siteId }).environment().get().resolve();
    return environment.isOk() ? unconfiguredRequiredEntriesOf(environment.unwrap()) : [];
  } catch {
    return [];
  }
}
