import type { FilesCommandDependencies } from './files-command-context';
import { FILES_ERROR_PREFIX, isValidFilePath, resolveFilesCommandContext } from './files-command-context';

export interface CommandFilesGetOptions {
  storeName: string;
  path: string;
  /** Download the file to this path instead of printing its metadata. */
  out?: string;
  siteId?: string;
  target?: string;
}

/** `walde files get <store> --path <path> [--out <file>]`: a file's metadata, or the file downloaded to a path. */
export class CommandFilesGet {
  constructor(private readonly dependencies: FilesCommandDependencies) {}

  async execute(options: CommandFilesGetOptions): Promise<void> {
    const presenter = this.dependencies.presenter;
    if (!isValidFilePath(options.path)) {
      presenter.presentInvalidPath(options.path);
      return;
    }
    const { siteId, walde } = await resolveFilesCommandContext(this.dependencies, options);
    const store = walde.site({ id: siteId }).files().store({ name: options.storeName });
    const failed = (message: string): void => {
      if (message.startsWith(FILES_ERROR_PREFIX.storeNotFound)) {
        presenter.presentFileStoreNotFound({ storeName: options.storeName, siteId });
      } else if (message.startsWith(FILES_ERROR_PREFIX.fileNotFound)) {
        presenter.presentFileNotFound({ storeName: options.storeName, path: options.path });
      } else {
        presenter.presentError(message);
      }
    };

    if (options.out !== undefined) {
      const downloaded = await store.download({ path: options.path, destPath: options.out }).resolve();
      if (downloaded.isErr()) {
        failed(downloaded.unwrapErr());
        return;
      }
      presenter.presentFileDownloaded({ storeName: options.storeName, path: options.path, destPath: options.out });
      return;
    }

    const got = await store.get({ path: options.path }).resolve();
    if (got.isErr()) {
      failed(got.unwrapErr());
      return;
    }
    const found = got.unwrap();
    if (found.isNone()) {
      presenter.presentFileNotFound({ storeName: options.storeName, path: options.path });
      return;
    }
    presenter.presentFile(found.value);
  }
}
