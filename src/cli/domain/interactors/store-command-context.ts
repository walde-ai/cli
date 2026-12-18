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

/**
 * The key object of one document, built from the command's values and the
 * store's summary: the partition key alone for a store without a sort key,
 * and both attributes for a store with one. `--sort-key` is required exactly
 * when the store has a sort key; a missing or a superfluous one is a
 * `UserError`, which exits with code 1.
 */
export function buildStoreItemKey(input: {
  store: SiteStoreSummary;
  key: string;
  sortKey?: string;
}): Record<string, string> {
  const sortKeyName = input.store.sortKey ?? '';
  if (sortKeyName === '') {
    if (input.sortKey !== undefined) {
      throw new UserError(
        `The store "${input.store.name}" has no sort key; drop --sort-key and pass only --key <${input.store.partitionKey}>.`,
      );
    }
    return { [input.store.partitionKey]: input.key };
  }
  if (input.sortKey === undefined || input.sortKey === '') {
    throw new UserError(
      `The store "${input.store.name}" has the sort key "${sortKeyName}"; pass it with --sort-key <value>.`,
    );
  }
  return { [input.store.partitionKey]: input.key, [sortKeyName]: input.sortKey };
}

/**
 * How a command names one document in its messages: the partition value, or
 * `<partition value> / <sort value>` for a store with a sort key.
 */
export function describeStoreItemKey(key: string, sortKey?: string): string {
  return sortKey === undefined || sortKey === '' ? key : `${key} / ${sortKey}`;
}
