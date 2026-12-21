import type { SiteFileStore, WaldeFile, WaldeFilesPage } from '@walde.ai/sdk';

/** One page of `walde files ls`, and how it was asked for. */
export interface PresentFilesPageInput {
  readonly storeName: string;
  readonly prefix: string;
  readonly page: WaldeFilesPage;
  readonly json: boolean;
}

/** The output of the `walde files` commands: every line and failure sentence of spec-03. */
export interface IFilesPresenter {
  presentFilesCreated(input: { name: string; fileName: string; className: string }): void;
  presentFileStores(stores: readonly SiteFileStore[]): void;
  presentFilesPage(input: PresentFilesPageInput): void;
  presentFileSaved(input: { storeName: string; path: string }): void;
  presentFile(file: WaldeFile): void;
  presentFileDownloaded(input: { storeName: string; path: string; destPath: string }): void;
  requestDeleteConfirmation(input: { storeName: string; path: string }): Promise<boolean>;
  presentFileDeleted(input: { storeName: string; path: string }): void;
  presentDeletionCancelled(): void;
  presentFileStoreNotFound(input: { storeName: string; siteId: string }): void;
  presentFileNotFound(input: { storeName: string; path: string }): void;
  presentContentTypeRefused(input: { storeName: string; contentType: string }): void;
  presentUnknownContentType(filePath: string): void;
  presentFileTooLarge(input: { filePath: string; size: number; storeName: string; maxSizeBytes: number }): void;
  presentInvalidPath(path: string): void;
  presentError(message: string): void;
}
