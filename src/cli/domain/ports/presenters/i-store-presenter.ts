import type { SiteStoreDocument, SiteStorePage, SiteStoreSummary } from '@walde.ai/sdk';

export interface PresentStoreScanInput {
  readonly storeName: string;
  readonly partitionKey: string;
  readonly page: SiteStorePage;
  readonly limit: number;
  readonly limitSpecified: boolean;
  readonly search: string;
  readonly json: boolean;
}

export interface IStorePresenter {
  presentStores(stores: readonly SiteStoreSummary[]): void;
  presentScanPage(input: PresentStoreScanInput): void;
  presentDocument(document: SiteStoreDocument): void;
  presentDocumentNotFound(input: { storeName: string; partitionKey: string; key: string }): void;
  presentDocumentSaved(input: { storeName: string; keyValue: string }): void;
  presentSchemaMismatch(input: { storeName: string; schemaVersion: string; errorMessage: string }): void;
  requestDeleteConfirmation(input: { storeName: string; keyValue: string }): Promise<boolean>;
  presentDocumentDeleted(input: { storeName: string; keyValue: string }): void;
  presentDeletionCancelled(): void;
  presentStoreNotFound(storeName: string): void;
  presentError(message: string): void;
}
