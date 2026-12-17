import {
  CredentialsProvider,
  MakeWaldeAdmin,
  ProjectWorkspaceConfig,
  WaldeError,
  WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

export interface CloudDeploySiteOptions {
  readonly siteId?: string;
  readonly target?: string;
}

export interface CloudDeploySite {
  readonly siteId: string;
  /** `Bonanno Rappresentanze (prod)`: the site's name and the stage, or the id given. */
  readonly siteLabel: string;
  readonly walde: ReturnType<typeof MakeWaldeAdmin>;
}

/**
 * Resolves the site of `walde cloud deploy list` and `status` as
 * `walde user-pool list` does: `--site-id` wins, otherwise `--target` (default
 * `prod`) selects a stage of the workspace's project. Reads the site once for
 * the `Site:` line.
 */
export async function resolveCloudDeploySite(
  deps: {
    readonly credentialsProvider: CredentialsProvider;
    readonly workspaceConfigRepo: WorkspaceConfigRepo;
    readonly resolveTarget: ResolveTarget;
    readonly configLoader: ILoadConfig;
  },
  options: CloudDeploySiteOptions,
): Promise<CloudDeploySite> {
  let workspaceConfig: ProjectWorkspaceConfig | undefined;
  if (!options.siteId) {
    const found = await deps.workspaceConfigRepo.findWorkspace();
    if (!found) {
      throw new UserError(
        'No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.',
      );
    }
    workspaceConfig = found;
  }

  const { siteId } = await deps.resolveTarget.execute({
    siteIdOption: options.siteId,
    targetOption: options.target,
    workspaceConfig,
  });

  const config = await deps.configLoader.execute();
  const walde = MakeWaldeAdmin({
    credentialsProvider: deps.credentialsProvider,
    endpoint: config.settings.endpoint,
    clientId: config.settings.clientId,
    region: config.settings.region,
    s3ClientFactory: config.s3ClientFactory,
  });

  const siteResult = await walde.site({ id: siteId }).get().resolve();
  if (siteResult.isErr()) {
    throw new UserError(siteResult.unwrapErr());
  }
  const stageLabel = options.siteId ? siteId : (options.target ?? 'prod');
  return { siteId, siteLabel: `${siteResult.unwrap().name} (${stageLabel})`, walde };
}

/** Runs a chain builder, turning a `WaldeError` it throws (an invalid `limit`) into a `UserError`. */
export function buildChain<T>(build: () => T): T {
  try {
    return build();
  } catch (error) {
    if (error instanceof WaldeError) {
      throw new UserError(error.message);
    }
    throw error;
  }
}
