import type { FilesCommandDependencies } from './files-command-context';
import { FILES_ERROR_PREFIX, isValidFilePath, resolveFilesCommandContext } from './files-command-context';

export interface CommandFilesDeleteOptions {
  storeName: string;
  path: string;
  confirm?: boolean;
  siteId?: string;
  target?: string;
}

/** `walde files delete <store> --path <path> --confirm`: delete one file; a file already gone is deleted. */
export class CommandFilesDelete {
  constructor(private readonly dependencies: FilesCommandDependencies) {}

  async execute(options: CommandFilesDeleteOptions): Promise<void> {
    const presenter = this.dependencies.presenter;
    if (!isValidFilePath(options.path)) {
      presenter.presentInvalidPath(options.path);
      return;
    }
    const confirmed = options.confirm === true
      || (await presenter.requestDeleteConfirmation({ storeName: options.storeName, path: options.path }));
    if (!confirmed) {
      presenter.presentDeletionCancelled();
      return;
    }
    const { siteId, walde } = await resolveFilesCommandContext(this.dependencies, options);
    const result = await walde.site({ id: siteId }).files().store({ name: options.storeName }).delete({ path: options.path }).resolve();
    if (result.isErr()) {
      const message = result.unwrapErr();
      if (message.startsWith(FILES_ERROR_PREFIX.storeNotFound)) {
        presenter.presentFileStoreNotFound({ storeName: options.storeName, siteId });
        return;
      }
      presenter.presentError(message);
      return;
    }
    presenter.presentFileDeleted({ storeName: options.storeName, path: options.path });
  }
}
