import * as fs from 'fs';

import type { FilesCommandDependencies } from './files-command-context';
import { FILES_ERROR_PREFIX, contentTypeOfFile, findFileStore, isValidFilePath, resolveFilesCommandContext } from './files-command-context';

export interface CommandFilesPutOptions {
  storeName: string;
  path: string;
  file: string;
  contentType?: string;
  siteId?: string;
  target?: string;
}

/**
 * `walde files put <store> --path <path> --file <file> [--content-type t]`:
 * the content type from the file's extension unless given, the store's
 * size limit checked before the upload, then the file straight to the
 * storage through the admin client's put.
 */
export class CommandFilesPut {
  constructor(private readonly dependencies: FilesCommandDependencies) {}

  async execute(options: CommandFilesPutOptions): Promise<void> {
    const presenter = this.dependencies.presenter;
    if (!isValidFilePath(options.path)) {
      presenter.presentInvalidPath(options.path);
      return;
    }
    const contentType = options.contentType ?? contentTypeOfFile(options.file);
    if (contentType === null) {
      presenter.presentUnknownContentType(options.file);
      return;
    }
    let size: number;
    try {
      const stats = await fs.promises.stat(options.file);
      if (!stats.isFile()) {
        presenter.presentError(`'${options.file}' is not a file.`);
        return;
      }
      size = stats.size;
    } catch (error) {
      presenter.presentError(`Cannot read '${options.file}': ${error instanceof Error ? error.message : String(error)}`);
      return;
    }

    const { siteId, walde } = await resolveFilesCommandContext(this.dependencies, options);
    const lookup = await findFileStore({ walde, siteId, storeName: options.storeName });
    if (lookup.kind === 'error') {
      presenter.presentError(lookup.message);
      return;
    }
    if (lookup.kind === 'not-found') {
      presenter.presentFileStoreNotFound({ storeName: options.storeName, siteId });
      return;
    }
    if (size > lookup.store.maxSizeBytes) {
      presenter.presentFileTooLarge({ filePath: options.file, size, storeName: options.storeName, maxSizeBytes: lookup.store.maxSizeBytes });
      return;
    }

    const result = await walde
      .site({ id: siteId })
      .files()
      .store({ name: options.storeName })
      .put({ path: options.path, file: options.file, contentType })
      .resolve();
    if (result.isErr()) {
      const message = result.unwrapErr();
      if (message.startsWith(FILES_ERROR_PREFIX.contentTypeRefused)) {
        presenter.presentContentTypeRefused({ storeName: options.storeName, contentType });
        return;
      }
      if (message.startsWith(FILES_ERROR_PREFIX.storeNotFound)) {
        presenter.presentFileStoreNotFound({ storeName: options.storeName, siteId });
        return;
      }
      presenter.presentError(message);
      return;
    }
    presenter.presentFileSaved({ storeName: options.storeName, path: options.path });
  }
}
