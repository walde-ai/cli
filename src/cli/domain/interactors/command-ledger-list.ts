import { LedgerCommand } from './ledger-command-context';

export interface CommandLedgerListOptions {
  siteId?: string;
  target?: string;
}

/** `walde ledger list`: the site's ledgers, their charts, book counts and termination protection. */
export class CommandLedgerList extends LedgerCommand {
  async execute(options: CommandLedgerListOptions): Promise<void> {
    const { siteId, walde } = await this.resolveSite(options);
    const result = await walde.site({ id: siteId }).ledgers().list().resolve();
    if (result.isErr()) {
      this.presenter.presentError(result.unwrapErr().message);
      return;
    }
    this.presenter.presentLedgers(result.unwrap());
  }
}
