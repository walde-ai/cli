import {
  CredentialsProvider,
  MakeWaldeAdmin,
  ProjectWorkspaceConfig,
  SiteStoreSummary,
  WaldeAdmin,
  WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

export interface StoreCommandAdminContext {
  readonly siteId: string;
  readonly walde: WaldeAdmin;
}

export async function resolveStoreCommandContext(input: {
  credentialsProvider: CredentialsProvider;
  workspaceConfigRepo: WorkspaceConfigRepo;
  resolveTarget: ResolveTarget;
  configLoader: ILoadConfig;
  siteId?: string;
  target?: string;
}): Promise<StoreCommandAdminContext> {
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

  const { siteId } = await input.resolveTarget.execute({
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

  return { siteId, walde };
}

export async function findStoreSummary(input: {
  walde: WaldeAdmin;
  siteId: string;
  storeName: string;
}): Promise<{ kind: 'found'; store: SiteStoreSummary } | { kind: 'not-found' } | { kind: 'error'; message: string }> {
  const listed = await input.walde.site({ id: input.siteId }).stores().list().resolve();
  if (listed.isErr()) {
    return { kind: 'error', message: listed.unwrapErr() };
  }
  const store = listed.unwrap().find((entry): boolean => entry.name === input.storeName);
  if (store === undefined) {
    return { kind: 'not-found' };
  }
  return { kind: 'found', store };
}
