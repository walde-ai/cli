import type { FilesCommandDependencies } from './files-command-context';
import { FILES_ERROR_PREFIX, isValidFilePath, resolveFilesCommandContext } from './files-command-context';

export interface CommandFilesLsOptions {
  storeName: string;
  prefix?: string;
  cursor?: string;
  json?: boolean;
  siteId?: string;
  target?: string;
}

/** `walde files ls <store> [--prefix p] [--cursor c] [--json]`: one page of a store's files. */
export class CommandFilesLs {
  constructor(private readonly dependencies: FilesCommandDependencies) {}

  async execute(options: CommandFilesLsOptions): Promise<void> {
    const presenter = this.dependencies.presenter;
    const prefix = options.prefix ?? '';
    if (prefix !== '' && !isValidFilePath(prefix.endsWith('/') ? prefix.slice(0, -1) : prefix)) {
      presenter.presentInvalidPath(prefix);
      return;
    }
    const { siteId, walde } = await resolveFilesCommandContext(this.dependencies, options);
    let listing = walde.site({ id: siteId }).files().store({ name: options.storeName }).list({ prefix });
    if (options.cursor !== undefined && options.cursor !== '') {
      listing = listing.cursor(options.cursor);
    }
    const result = await listing.resolve();
    if (result.isErr()) {
      const message = result.unwrapErr();
      if (message.startsWith(FILES_ERROR_PREFIX.storeNotFound)) {
        presenter.presentFileStoreNotFound({ storeName: options.storeName, siteId });
        return;
      }
      presenter.presentError(message);
      return;
    }
    presenter.presentFilesPage({ storeName: options.storeName, prefix, page: result.unwrap(), json: options.json === true });
  }
}
