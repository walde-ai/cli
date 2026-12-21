import type { FilesCommandDependencies } from './files-command-context';
import { resolveFilesCommandContext } from './files-command-context';

export interface CommandFilesListOptions {
  siteId?: string;
  target?: string;
}

/** `walde files list`: the site's file stores, from its registry. */
export class CommandFilesList {
  constructor(private readonly dependencies: FilesCommandDependencies) {}

  async execute(options: CommandFilesListOptions): Promise<void> {
    const { siteId, walde } = await resolveFilesCommandContext(this.dependencies, options);
    const listed = await walde.site({ id: siteId }).files().list().resolve();
    if (listed.isErr()) {
      this.dependencies.presenter.presentError(listed.unwrapErr());
      return;
    }
    this.dependencies.presenter.presentFileStores(listed.unwrap());
  }
}
