import { Command } from 'commander';

import { CommandCaseCancel } from '@/cli/domain/interactors/case/command-case-cancel';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseCancelCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('cancel')
    .description('End the latest run of a case at once, and resolve the case as cancelled')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .option('--confirm', 'Cancel the run without asking', false))
    .action(async (named: string, flags: CaseTargetFlags & { readonly confirm: boolean }) => {
      await runCaseCommand(() => new CommandCaseCancel(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
