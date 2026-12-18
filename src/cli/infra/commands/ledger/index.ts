import { Command, InvalidArgumentError } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import type { LedgerCommand } from '@/cli/domain/interactors/ledger-command-context';
import { CommandLedgerCreate } from '@/cli/domain/interactors/command-ledger-create';
import { CommandLedgerList } from '@/cli/domain/interactors/command-ledger-list';
import { CommandLedgerPost, CommandLedgerReverse } from '@/cli/domain/interactors/command-ledger-post';
import {
  CommandLedgerAudit,
  CommandLedgerBalance,
  CommandLedgerBooks,
  CommandLedgerEntries,
  CommandLedgerEntry,
  CommandLedgerLines,
  CommandLedgerTrialBalance,
} from '@/cli/domain/interactors/command-ledger-read';
import { IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { ILedgerPresenter } from '@/cli/domain/ports/presenters/i-ledger-presenter';
import { Runtime } from '@/cli/infra/runtime';
import { withCommonOptions } from '../common-options';

/** What the `walde ledger` commands need. */
export type LedgerCommandDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: ILedgerPresenter;
  projectRepository: IProjectRepository;
};

type LedgerCommandClass<T extends LedgerCommand> = new (
  ...args: ConstructorParameters<typeof CommandLedgerList>
) => T;

interface SiteOptions {
  siteId?: string;
  target?: string;
}

interface BookOptions extends SiteOptions {
  book?: string;
}

interface RangeOptions {
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

function interactor<T extends LedgerCommand>(deps: LedgerCommandDependencies, Interactor: LedgerCommandClass<T>): T {
  return new Interactor(
    deps.credentialsProvider,
    deps.presenter,
    new FileWorkspaceConfigRepo(),
    new ResolveTarget(deps.projectRepository),
    deps.configLoader,
  );
}

function withSiteOptions(command: Command): Command {
  return command
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)');
}

/** `--book` is checked by the interactor, so a missing one prints the spec's message rather than commander's. */
function withBookOptions(command: Command): Command {
  return withSiteOptions(command.option('--book <book>', 'Book id (typically one per company)'));
}

function withRangeOptions(command: Command): Command {
  return command
    .option('--from <timestamp>', 'Earliest recording time, ISO 8601 with milliseconds (e.g. 2026-12-01T00:00:00.000Z)')
    .option('--to <timestamp>', 'Latest recording time, ISO 8601 with milliseconds')
    .option('--limit <n>', 'Items per page, 1 to 100 (default: 50)', parseLimit)
    .option('--cursor <cursor>', 'Cursor of the next page, from a previous listing');
}

function parseLimit(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    throw new InvalidArgumentError('--limit must be an integer from 1 to 100.');
  }
  return parsed;
}

function collect(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

function run(work: () => Promise<void>): Promise<void> {
  return new Runtime().run(work);
}

export function createLedgerCommandGroup(deps: LedgerCommandDependencies): Command {
  const command = new Command('ledger');
  command.description('Manage double-entry ledgers and their books');

  command.addCommand(withCommonOptions(new Command('create')
    .description('Scaffold a ledger at dev/cloud/src/ledgers/<name>.ts over a chart of accounts')
    .argument('<name>', 'Ledger name, which is its file name (e.g. books)')
    .option('--chart <chart>', 'The chart of accounts the ledger posts against (e.g. italian-gaap)')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (name: string, options: { chart?: string; targetPath?: string }) => {
      await run(async () => new CommandLedgerCreate(deps.presenter).execute({ name, ...options }));
    })));

  command.addCommand(withCommonOptions(withSiteOptions(new Command('list'))
    .description('List the ledgers of a site')
    .action(async (options: SiteOptions) => {
      await run(async () => interactor(deps, CommandLedgerList).execute(options));
    })));

  command.addCommand(withCommonOptions(withSiteOptions(new Command('books'))
    .description('List the books of a ledger: a book appears with its first post')
    .argument('<name>', 'Ledger name')
    .option('--limit <n>', 'Books per page, 1 to 100 (default: 50)', parseLimit)
    .option('--cursor <cursor>', 'Cursor of the next page, from a previous listing')
    .action(async (name: string, options: SiteOptions & { limit?: number; cursor?: string }) => {
      await run(async () => interactor(deps, CommandLedgerBooks).execute({ ...options, name }));
    })));

  command.addCommand(withCommonOptions(withRangeOptions(withBookOptions(new Command('entries')))
    .description('List the entries of a book in recording order')
    .argument('<name>', 'Ledger name')
    .action(async (name: string, options: BookOptions & RangeOptions) => {
      await run(async () => interactor(deps, CommandLedgerEntries).execute({ ...options, name }));
    })));

  command.addCommand(withCommonOptions(withBookOptions(new Command('entry'))
    .description('Print one entry as JSON, amounts as decimal strings')
    .argument('<name>', 'Ledger name')
    .argument('<id>', 'Entry id')
    .action(async (name: string, id: string, options: BookOptions) => {
      await run(async () => interactor(deps, CommandLedgerEntry).execute({ ...options, name, id }));
    })));

  command.addCommand(withCommonOptions(withBookOptions(new Command('post'))
    .description('Post a balanced entry from a JSON file holding the HTTP entry object (amounts as decimal strings in minor units)')
    .argument('<name>', 'Ledger name')
    .requiredOption('--file <path>', 'Path to a JSON file holding the entry')
    .action(async (name: string, options: BookOptions & { file: string }) => {
      await run(async () => interactor(deps, CommandLedgerPost).execute({ ...options, name, filePath: options.file }));
    })));

  command.addCommand(withCommonOptions(withBookOptions(new Command('reverse'))
    .description('Post the reversal of an entry, reversal:<id>, flipping every line')
    .argument('<name>', 'Ledger name')
    .argument('<id>', 'Id of the entry to reverse')
    .requiredOption('--date <date>', 'Accounting date of the reversal, YYYY-MM-DD')
    .option('--description <text>', 'Description of the reversal')
    .action(async (name: string, id: string, options: BookOptions & { date: string; description?: string }) => {
      await run(async () => interactor(deps, CommandLedgerReverse).execute({ ...options, name, id }));
    })));

  command.addCommand(withCommonOptions(withBookOptions(new Command('balance'))
    .description('Print the balances of accounts of a book, in minor units')
    .argument('<name>', 'Ledger name')
    .option('--account <code>', 'Account code; repeat for several accounts (at most 100)', collect)
    .action(async (name: string, options: BookOptions & { account?: string[] }) => {
      await run(async () => interactor(deps, CommandLedgerBalance).execute({ ...options, name, accounts: options.account }));
    })));

  command.addCommand(withCommonOptions(withBookOptions(new Command('trial-balance'))
    .description('Print the trial balance of a book: every posted account by type, with the totals per currency')
    .argument('<name>', 'Ledger name')
    .action(async (name: string, options: BookOptions) => {
      await run(async () => interactor(deps, CommandLedgerTrialBalance).execute({ ...options, name }));
    })));

  command.addCommand(withCommonOptions(withRangeOptions(withBookOptions(new Command('lines')))
    .description('List the lines of one account of a book in recording order')
    .argument('<name>', 'Ledger name')
    .option('--account <code>', 'Account code')
    .action(async (name: string, options: BookOptions & RangeOptions & { account?: string }) => {
      await run(async () => interactor(deps, CommandLedgerLines).execute({ ...options, name }));
    })));

  command.addCommand(withCommonOptions(withBookOptions(new Command('audit'))
    .description("Compare every account's balance with the sum of its lines; exits 1 on a discrepancy")
    .argument('<name>', 'Ledger name')
    .action(async (name: string, options: BookOptions) => {
      await run(async () => interactor(deps, CommandLedgerAudit).execute({ ...options, name }));
    })));

  return command;
}
