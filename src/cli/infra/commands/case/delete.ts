import { Command } from 'commander';

import { CommandCaseDelete } from '@/cli/domain/interactors/case/command-case-delete';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseDeleteCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('delete')
    .description('Delete a resolved case for good, with its runs, comments and files')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .option('--confirm', 'Delete the case without asking', false))
    .action(async (named: string, flags: CaseTargetFlags & { readonly confirm: boolean }) => {
      await runCaseCommand(() => new CommandCaseDelete(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
