import { AccountCommand, type AccountCommandOptions, describeBook } from './account-command-context';

export interface CommandAccountStatusOptions extends AccountCommandOptions {
  code: string;
}

/**
 * `walde account deactivate` and `walde account reactivate`: both are
 * idempotent, so a second call prints the same line.
 */
export class CommandAccountDeactivate extends AccountCommand {
  async execute(options: CommandAccountStatusOptions): Promise<void> {
    const target = { ...this.requireTarget('deactivate', options), code: options.code };
    await this.run(
      target,
      options,
      async (book) => await book.account(options.code).deactivate().resolve(),
      (account) => this.presenter.presentDone(`Deactivated account ${account.code} ${describeBook(target)}.`),
    );
  }
}

export class CommandAccountReactivate extends AccountCommand {
  async execute(options: CommandAccountStatusOptions): Promise<void> {
    const target = { ...this.requireTarget('reactivate', options), code: options.code };
    await this.run(
      target,
      options,
      async (book) => await book.account(options.code).reactivate().resolve(),
      (account) => this.presenter.presentDone(`Reactivated account ${account.code} ${describeBook(target)}.`),
    );
  }
}
