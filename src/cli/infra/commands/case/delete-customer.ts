import { Command } from 'commander';

import { CommandCaseDeleteCustomer } from '@/cli/domain/interactors/case/command-case-delete-customer';

import { getStageFromCommand } from '../common-options';
import { createSiteCommandFlow, runCaseCommand, withSiteTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseDeleteCustomerFlags extends CaseTargetFlags {
  readonly user?: string;
  readonly status?: string;
  readonly confirm: boolean;
}

export function createCaseDeleteCustomerCommand(deps: CaseCommandGroupDependencies): Command {
  return withSiteTargetOptions(new Command('delete-customer')
    .description('Delete all cases that a customer has opened, with their runs, comments and files')
    .argument('[identifier]', 'The person, by the exact identifier that the start of the case gave')
    .option('--user <user>', 'The user of a pool, as <pool>:<user id>')
    .option('--confirm', 'Delete the cases without asking', false)
    .option('--status <id>', 'Show how far a deletion is that has started'))
    .action(async (identifier: string | undefined, flags: CaseDeleteCustomerFlags, command: Command) => {
      const options = { ...flags, identifier, stage: getStageFromCommand(command) };
      await runCaseCommand(() => new CommandCaseDeleteCustomer(createSiteCommandFlow(deps), deps.presenter).execute(options));
    });
}
