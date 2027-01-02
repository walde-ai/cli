import type { LinkedAccount } from '@walde.ai/sdk';

/** Output of `walde linked-account`. */
export interface ILinkedAccountPresenter {
  presentAccounts(accounts: readonly LinkedAccount[]): void;
  /** `list --json`: what the API answered. */
  presentAccountsJson(accounts: readonly LinkedAccount[]): void;
  /** Who gets the messages of an account now, after `set-agent` and `remove-agent`. */
  presentChanged(account: LinkedAccount): void;
  presentChangedJson(account: LinkedAccount): void;
  /** `Error: <message>`; exits 1. */
  presentError(error: Error): void;
}
