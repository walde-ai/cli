import type { LinkedAccount } from '@walde.ai/sdk';

import { CHANNEL_NAMES, nameOfAccount } from '@/cli/domain/interactors/linked-account/find-linked-account';
import type { ILinkedAccountPresenter } from '@/cli/domain/ports/presenters/i-linked-account-presenter';

import { tableLines } from './case-table';
import { CliTheme } from './cli-theme';

const HEAD = ['Account', 'Channel', 'Person', 'Default agent', 'Other agents'];

const STATE_WORDS = { available: '', unavailable: ' (not available)', unknown: ' (could not be checked)', hidden: ' (no access to its project)' } as const;

/** The lines of `walde linked-account list`. */
export function linkedAccountLines(accounts: readonly LinkedAccount[]): readonly string[] {
  return tableLines(HEAD, accounts.map((account) => [nameOfAccount(account), CHANNEL_NAMES[account.channel], account.email, ...routingWords(account)]));
}

function routingWords({ routing }: LinkedAccount): readonly [string, string] {
  if (routing.kind === 'walde') {
    return ['Walde', '-'];
  }
  const project = routing.projectName === '' ? '' : ` · ${routing.projectName}`;
  return [`${nameOfAgent(routing)}${project}${STATE_WORDS[routing.state]}`, routing.policy === 'open' ? 'reachable' : 'not reachable'];
}

/** The profile stands for an agent whose name nobody knows any more. */
function nameOfAgent({ agentName, profile, state }: Extract<LinkedAccount['routing'], { kind: 'agent' }>): string {
  if (state === 'hidden') {
    return 'Hidden agent';
  }
  return agentName === '' ? profile : agentName;
}

/** The lines of `walde linked-account`. An error goes to stderr as `Error: <sentence>` and sets exit code 1. */
export class LinkedAccountPresenterV1 implements ILinkedAccountPresenter {
  constructor(private readonly io: { readonly write: (text: string) => void; readonly writeError: (text: string) => void }) {}

  presentAccounts(accounts: readonly LinkedAccount[]): void {
    const lines = accounts.length === 0 ? ['No account on WhatsApp or Telegram is linked to a person of this business.'] : linkedAccountLines(accounts);
    for (const line of lines) {
      this.line(line);
    }
  }

  presentAccountsJson(linkedAccounts: readonly LinkedAccount[]): void {
    this.line(JSON.stringify({ linkedAccounts }));
  }

  presentChanged(account: LinkedAccount): void {
    const { routing } = account;
    this.line(routing.kind === 'walde'
      ? `Walde gets the messages of ${nameOfAccount(account)}.`
      : `${nameOfAgent(routing)} gets the messages of ${nameOfAccount(account)}. Walde cannot be reached from this account.`);
  }

  presentChangedJson(linkedAccount: LinkedAccount): void {
    this.line(JSON.stringify({ linkedAccount }));
  }

  presentError({ message }: Error): void {
    this.io.writeError(`${CliTheme.error(`Error: ${message}`)}\n`);
    process.exitCode = 1;
  }

  private line(text: string): void {
    this.io.write(`${text}\n`);
  }
}
