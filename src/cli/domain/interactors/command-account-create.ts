import type { WaldeAccountInput } from '@walde.ai/sdk';

import { AccountCommand, type AccountCommandOptions, describeBook, readJsonObjectFile } from './account-command-context';

export interface CommandAccountCreateOptions extends AccountCommandOptions {
  filePath: string;
}

/**
 * `walde account create --chart <chart> --book <book> --file account.json`:
 * creates the account the file describes. `create` is idempotent by code,
 * so an account that exists with the same values is reported as existing.
 */
export class CommandAccountCreate extends AccountCommand {
  async execute(options: CommandAccountCreateOptions): Promise<void> {
    const base = this.requireTarget('create', options);
    const input = readJsonObjectFile(options.filePath, 'account') as unknown as WaldeAccountInput;
    const target = { ...base, code: typeof input.code === 'string' ? input.code : '' };
    await this.run(
      target,
      options,
      async (book) => await book.create(input).resolve(),
      ({ outcome, account }) => this.presenter.presentDone(
        outcome === 'created'
          ? `Created account ${account.code} (${account.name}) ${describeBook(target)}.`
          : `Account ${account.code} (${account.name}) already exists with these values ${describeBook(target)}.`,
      ),
    );
  }
}
