import { AccountCommand, type AccountCommandOptions, describeBook } from './account-command-context';

export interface CommandAccountRenameOptions extends AccountCommandOptions {
  code: string;
  name: string;
}

/** `walde account rename --chart <chart> --book <book> <code> --name <name>`. */
export class CommandAccountRename extends AccountCommand {
  async execute(options: CommandAccountRenameOptions): Promise<void> {
    const target = { ...this.requireTarget('rename', options), code: options.code };
    await this.run(
      target,
      options,
      async (book) => await book.account(options.code).rename({ name: options.name }).resolve(),
      (account) => this.presenter.presentDone(`Renamed account ${account.code} to ${account.name} ${describeBook(target)}.`),
    );
  }
}
