import {
  CredentialsProvider,
  MakeWaldeAdmin,
  ProjectWorkspaceConfig,
  SiteEnvironment,
  WaldeAdmin,
  WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

export interface EnvCommandAdminContext {
  readonly siteId: string;
  readonly siteLabel: string;
  readonly walde: WaldeAdmin;
}

export async function resolveEnvCommandContext(input: {
  credentialsProvider: CredentialsProvider;
  workspaceConfigRepo: WorkspaceConfigRepo;
  resolveTarget: ResolveTarget;
  configLoader: ILoadConfig;
  siteId?: string;
  target?: string;
}): Promise<EnvCommandAdminContext> {
  let workspaceConfig: ProjectWorkspaceConfig | undefined;

  if (!input.siteId) {
    const found = await input.workspaceConfigRepo.findWorkspace();
    if (!found) {
      throw new UserError(
        'No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.',
      );
    }
    workspaceConfig = found;
  }

  const resolved = await input.resolveTarget.execute({
    siteIdOption: input.siteId,
    targetOption: input.target,
    workspaceConfig,
  });

  const config = await input.configLoader.execute();
  const walde = MakeWaldeAdmin({
    credentialsProvider: input.credentialsProvider,
    endpoint: config.settings.endpoint,
    clientId: config.settings.clientId,
    region: config.settings.region,
    s3ClientFactory: config.s3ClientFactory,
  });

  const stageLabel = input.target ?? (input.siteId ? '' : 'prod');
  const siteLabel = stageLabel !== '' ? `${resolved.siteId} (${stageLabel})` : resolved.siteId;

  return { siteId: resolved.siteId, siteLabel, walde };
}

export async function readSiteEnvironmentOrThrow(
  walde: WaldeAdmin,
  siteId: string,
): Promise<SiteEnvironment> {
  const result = await walde.site({ id: siteId }).environment().get().resolve();
  if (result.isErr()) {
    throw new UserError(result.unwrapErr());
  }
  return result.unwrap();
}

export async function waitForEnvReadyOrThrow(
  walde: WaldeAdmin,
  siteId: string,
  waitSeconds: number,
): Promise<void> {
  if (!Number.isFinite(waitSeconds) || waitSeconds <= 0) {
    throw new UserError('--wait must be a positive number of seconds.');
  }
  const ready = await walde
    .site({ id: siteId })
    .environment()
    .ready({ timeoutMs: waitSeconds * 1000 })
    .resolve();
  if (ready.isErr()) {
    throw new UserError(ready.unwrapErr());
  }
}

export function undeclaredEntryError(name: string): UserError {
  return new UserError(
    `${name} is not declared by the Cloud APIs of this site. Declare it in the handler's environment member first.`,
  );
}
