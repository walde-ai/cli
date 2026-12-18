import { Command, InvalidArgumentError } from 'commander';

import { FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import type { AccountCommand } from '@/cli/domain/interactors/account-command-context';
import { CommandAccountCreate } from '@/cli/domain/interactors/command-account-create';
import { CommandAccountGet } from '@/cli/domain/interactors/command-account-get';
import { CommandAccountList } from '@/cli/domain/interactors/command-account-list';
import { CommandAccountPatchProperties, CommandAccountSetProperties } from '@/cli/domain/interactors/command-account-properties';
import { CommandAccountRename } from '@/cli/domain/interactors/command-account-rename';
import { CommandAccountDeactivate, CommandAccountReactivate } from '@/cli/domain/interactors/command-account-status';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { Runtime } from '@/cli/infra/runtime';
import { withCommonOptions } from '../common-options';
import type { ChartCommandDependencies } from '../chart/index';

type AccountCommandClass<T extends AccountCommand> = new (
  ...args: ConstructorParameters<typeof CommandAccountList>
) => T;

interface TargetOptions {
  chart?: string;
  book?: string;
  siteId?: string;
  target?: string;
}

function interactor<T extends AccountCommand>(deps: ChartCommandDependencies, Interactor: AccountCommandClass<T>): T {
  return new Interactor(
    deps.credentialsProvider,
    deps.presenter,
    new FileWorkspaceConfigRepo(),
    new ResolveTarget(deps.projectRepository),
    deps.configLoader,
  );
}

/**
 * The options every account command takes. `--chart` and `--book` are
 * checked by the interactor, so a missing one prints the spec's message
 * rather than commander's.
 */
function withTargetOptions(command: Command): Command {
  return command
    .option('--chart <chart>', 'Chart of accounts name')
    .option('--book <book>', 'Book id (typically one per company)')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)');
}

function parseLimit(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    throw new InvalidArgumentError('--limit must be an integer from 1 to 100.');
  }
  return parsed;
}

function run(work: () => Promise<void>): Promise<void> {
  return new Runtime().run(work);
}

export function createAccountCommandGroup(deps: ChartCommandDependencies): Command {
  const command = new Command('account');
  command.description('Manage the accounts of one book of a chart of accounts');

  command.addCommand(withCommonOptions(withTargetOptions(new Command('list'))
    .description('List the accounts of a book in code order')
    .option('--limit <n>', 'Accounts per page, 1 to 100 (default: 50)', parseLimit)
    .option('--cursor <cursor>', 'Cursor of the next page, from a previous list')
    .action(async (options: TargetOptions & { limit?: number; cursor?: string }) => {
      await run(async () => interactor(deps, CommandAccountList).execute(options));
    })));

  command.addCommand(withCommonOptions(withTargetOptions(new Command('get'))
    .description('Print one account as JSON')
    .argument('<code>', 'Account code')
    .action(async (code: string, options: TargetOptions) => {
      await run(async () => interactor(deps, CommandAccountGet).execute({ ...options, code }));
    })));

  command.addCommand(withCommonOptions(withTargetOptions(new Command('create'))
    .description('Create an account from a JSON file (code, name, type, normalBalance, currency, properties)')
    .requiredOption('--file <path>', 'Path to a JSON file holding the account')
    .action(async (options: TargetOptions & { file: string }) => {
      await run(async () => interactor(deps, CommandAccountCreate).execute({ ...options, filePath: options.file }));
    })));

  command.addCommand(withCommonOptions(withTargetOptions(new Command('rename'))
    .description('Rename an account')
    .argument('<code>', 'Account code')
    .requiredOption('--name <name>', 'The new name, 1 to 256 characters')
    .action(async (code: string, options: TargetOptions & { name: string }) => {
      await run(async () => interactor(deps, CommandAccountRename).execute({ ...options, code }));
    })));

  command.addCommand(withCommonOptions(withTargetOptions(new Command('set-properties'))
    .description("Replace an account's properties with a JSON object from a file")
    .argument('<code>', 'Account code')
    .requiredOption('--file <path>', 'Path to a JSON file holding the properties object')
    .action(async (code: string, options: TargetOptions & { file: string }) => {
      await run(async () => interactor(deps, CommandAccountSetProperties).execute({ ...options, code, filePath: options.file }));
    })));

  command.addCommand(withCommonOptions(withTargetOptions(new Command('patch-properties'))
    .description("Apply a JSON Merge Patch (RFC 7396) from a file to an account's properties")
    .argument('<code>', 'Account code')
    .requiredOption('--file <path>', 'Path to a JSON file holding the merge patch')
    .action(async (code: string, options: TargetOptions & { file: string }) => {
      await run(async () => interactor(deps, CommandAccountPatchProperties).execute({ ...options, code, filePath: options.file }));
    })));

  command.addCommand(withCommonOptions(withTargetOptions(new Command('deactivate'))
    .description('Deactivate an account: it refuses new postings and keeps its history')
    .argument('<code>', 'Account code')
    .action(async (code: string, options: TargetOptions) => {
      await run(async () => interactor(deps, CommandAccountDeactivate).execute({ ...options, code }));
    })));

  command.addCommand(withCommonOptions(withTargetOptions(new Command('reactivate'))
    .description('Reactivate a deactivated account')
    .argument('<code>', 'Account code')
    .action(async (code: string, options: TargetOptions) => {
      await run(async () => interactor(deps, CommandAccountReactivate).execute({ ...options, code }));
    })));

  return command;
}
