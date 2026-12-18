import { AccountCommand, type AccountCommandOptions, describeBook, readJsonObjectFile } from './account-command-context';

export interface CommandAccountPropertiesOptions extends AccountCommandOptions {
  code: string;
  filePath: string;
}

/**
 * `walde account set-properties` replaces an account's properties with the
 * file's object; `walde account patch-properties` applies the file as a JSON
 * Merge Patch (RFC 7396).
 */
export class CommandAccountSetProperties extends AccountCommand {
  async execute(options: CommandAccountPropertiesOptions): Promise<void> {
    const target = { ...this.requireTarget('set-properties', options), code: options.code };
    const properties = readJsonObjectFile(options.filePath, 'properties');
    await this.run(
      target,
      options,
      async (book) => await book.account(options.code).properties().set(properties).resolve(),
      (account) => this.presenter.presentDone(`Replaced the properties of account ${account.code} ${describeBook(target)}.`),
    );
  }
}

export class CommandAccountPatchProperties extends AccountCommand {
  async execute(options: CommandAccountPropertiesOptions): Promise<void> {
    const target = { ...this.requireTarget('patch-properties', options), code: options.code };
    const patch = readJsonObjectFile(options.filePath, 'patch');
    await this.run(
      target,
      options,
      async (book) => await book.account(options.code).properties().patch(patch).resolve(),
      (account) => this.presenter.presentDone(`Updated the properties of account ${account.code} ${describeBook(target)}.`),
    );
  }
}
