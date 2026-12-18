import { AccountCommand, type AccountCommandOptions } from './account-command-context';

export interface CommandAccountGetOptions extends AccountCommandOptions {
  code: string;
}

/** `walde account get --chart <chart> --book <book> <code>`: the account as JSON. */
export class CommandAccountGet extends AccountCommand {
  async execute(options: CommandAccountGetOptions): Promise<void> {
    const target = { ...this.requireTarget('get', options), code: options.code };
    await this.run(
      target,
      options,
      async (book) => await book.account(options.code).get().resolve(),
      (found) => {
        if (!found.isSome()) {
          this.presenter.presentAccountNotFound(target);
          return;
        }
        this.presenter.presentAccount(found.value);
      },
    );
  }
}
