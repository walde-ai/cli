import { AccountCommand, type AccountCommandOptions } from './account-command-context';

export interface CommandAccountListOptions extends AccountCommandOptions {
  limit?: number;
  cursor?: string;
}

/** `walde account list --chart <chart> --book <book>`: one page of the book's accounts in code order. */
export class CommandAccountList extends AccountCommand {
  async execute(options: CommandAccountListOptions): Promise<void> {
    const target = this.requireTarget('list', options);
    await this.run(
      target,
      options,
      async (book) => {
        let list = book.list();
        if (options.limit !== undefined) {
          list = list.limit(options.limit);
        }
        if (options.cursor !== undefined) {
          list = list.cursor(options.cursor);
        }
        return await list.resolve();
      },
      (page) => this.presenter.presentAccounts({ accounts: page.items, nextCursor: page.nextCursor, ...target, limit: options.limit }),
    );
  }
}
