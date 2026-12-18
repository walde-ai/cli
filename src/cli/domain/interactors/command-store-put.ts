import { readFileSync } from 'fs';

import type { CredentialsProvider, SiteStoreDocument, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IStorePresenter } from '@/cli/domain/ports/presenters/i-store-presenter';
import { describeStoreItemKey, findStoreSummary, resolveStoreCommandContext } from './store-command-context';

export interface CommandStorePutOptions {
  storeName: string;
  filePath: string;
  siteId?: string;
  target?: string;
}

function readDocumentFile(filePath: string): SiteStoreDocument {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf-8');
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new UserError(`Could not read document file '${filePath}': ${detail}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new UserError(`Document file '${filePath}' does not contain valid JSON: ${detail}`);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new UserError(`Document file '${filePath}' must contain a JSON object.`);
  }

  return parsed as SiteStoreDocument;
}

export class CommandStorePut {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IStorePresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
  ) {}

  async execute(options: CommandStorePutOptions): Promise<void> {
    const document = readDocumentFile(options.filePath);

    const { siteId, walde } = await resolveStoreCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });

    const lookup = await findStoreSummary({ walde, siteId, storeName: options.storeName });
    if (lookup.kind === 'error') {
      this.presenter.presentError(lookup.message);
      return;
    }
    if (lookup.kind === 'not-found') {
      this.presenter.presentStoreNotFound(options.storeName);
      return;
    }

    const result = await walde
      .site({ id: siteId })
      .stores()
      .store({ name: options.storeName })
      .put(document)
      .resolve();

    if (result.isErr()) {
      const errorMessage = result.unwrapErr();
      if (errorMessage.startsWith('store/schema-mismatch:')) {
        this.presenter.presentSchemaMismatch({
          storeName: options.storeName,
          schemaVersion: lookup.store.schemaVersion,
          errorMessage,
        });
        return;
      }
      if (errorMessage.startsWith('store/not-found:')) {
        this.presenter.presentStoreNotFound(options.storeName);
        return;
      }
      this.presenter.presentError(errorMessage);
      return;
    }

    const saved = result.unwrap();
    const sortKeyName = lookup.store.sortKey ?? '';
    const keyValue = describeStoreItemKey(
      String(saved[lookup.store.partitionKey] ?? ''),
      sortKeyName === '' ? undefined : String(saved[sortKeyName] ?? ''),
    );
    this.presenter.presentDocumentSaved({ storeName: options.storeName, keyValue });
  }
}
