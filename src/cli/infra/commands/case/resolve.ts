import { Command } from 'commander';

import { CommandCaseResolve } from '@/cli/domain/interactors/case/command-case-resolve';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseResolveFlags extends CaseTargetFlags {
  readonly resolution: string;
  readonly note?: string;
  readonly confirm: boolean;
}

export function createCaseResolveCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('resolve')
    .description('End a case with an outcome, and cancel its run when one is active')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .requiredOption('--resolution <resolution>', 'completed, duplicate, cancelled or no-action')
    .option('--note <text>', 'What was done')
    .option('--confirm', 'Cancel an active run without asking', false))
    .action(async (named: string, flags: CaseResolveFlags) => {
      await runCaseCommand(() => new CommandCaseResolve(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
