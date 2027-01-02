import type { SiteUserAccount, SiteUserAccountChannel, SiteUserLinkCode } from '@walde.ai/sdk';

import { CHANNEL_NAMES } from '@/cli/domain/interactors/linked-account/find-linked-account';
import type { IUserAccountsPresenter } from '@/cli/domain/ports/presenters/i-user-accounts-presenter';
import { formatFullTime, formatFullTimeInWords } from '@/cli/domain/utils/terminal-time';

import { tableLines } from './case-table';
import { CliTheme } from './cli-theme';

const HEAD = ['ID', 'CHANNEL', 'LINKED', 'LAST MESSAGE'];

export interface UserAccountsPresenterDependencies {
  readonly write: (text: string) => void;
  readonly writeError: (text: string) => void;
  /** The zone of the times; that of the machine without one. */
  readonly timeZone?: string;
}

/** The lines of `walde user link`, `accounts` and `unlink`. An error goes to stderr as `Error: <sentence>` and sets exit code 1. */
export class UserAccountsPresenterV1 implements IUserAccountsPresenter {
  constructor(private readonly dependencies: UserAccountsPresenterDependencies) {}

  presentCode({ code: { channel, code, expiresAt, url }, isLocal, user }: { readonly user: string; readonly code: SiteUserLinkCode; readonly isLocal: boolean }): void {
    const end = formatFullTimeInWords(expiresAt, this.dependencies.timeZone);
    if (isLocal) {
      this.lines(`Open this page while walde dev runs. It stands for the phone of ${user}, and works once, until ${end}.`, '', `  ${url}`);
      return;
    }
    this.lines(
      `Send this link to ${user}. It works once, until ${end}.`,
      '',
      `  ${url}`,
      '',
      `Or let them send the code ${code} to Walde on ${CHANNEL_NAMES[channel]}.`,
    );
  }

  presentCodeJson(code: SiteUserLinkCode): void {
    this.lines(JSON.stringify({ code }));
  }

  presentAccounts({ accounts, user }: { readonly user: string; readonly accounts: readonly SiteUserAccount[] }): void {
    if (accounts.length === 0) {
      this.lines(`${user} has no account on WhatsApp or Telegram.`);
      return;
    }
    const time = (iso: string): string => formatFullTime(iso, this.dependencies.timeZone);
    this.lines(...tableLines(HEAD, accounts.map(({ channel, id, lastMessageAt, linkedAt }) => [id, channel, time(linkedAt), time(lastMessageAt)])));
  }

  presentAccountsJson(accounts: readonly SiteUserAccount[]): void {
    this.lines(JSON.stringify({ accounts }));
  }

  presentUnlinked({ channel, user }: { readonly user: string; readonly channel: SiteUserAccountChannel }): void {
    this.lines(`${user} is no longer linked to this ${CHANNEL_NAMES[channel]} account.`);
  }

  presentError({ message }: Error): void {
    this.dependencies.writeError(`${CliTheme.error(`Error: ${message}`)}\n`);
    process.exitCode = 1;
  }

  private lines(...lines: readonly string[]): void {
    this.dependencies.write(`${lines.join('\n')}\n`);
  }
}
