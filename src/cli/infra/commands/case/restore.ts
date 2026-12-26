import { Command } from 'commander';

import { CommandCaseRestore } from '@/cli/domain/interactors/case/command-case-restore';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseRestoreFlags extends CaseTargetFlags {
  readonly attempt?: string;
  readonly confirm: boolean;
}

export function createCaseRestoreCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('restore')
    .description('Take the latest run of a case back to before a step, which runs again with all later ones; a step with a blocked version pauses the run')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .argument('<step>', 'Key of the step in the workflow')
    .option('--attempt <n>', 'Number of the attempt, or <visit>.<item>.<attempt> (default: the last one)')
    .option('--confirm', 'Restore the run without asking', false))
    .action(async (named: string, step: string, flags: CaseRestoreFlags) => {
      await runCaseCommand(() => new CommandCaseRestore(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named, step }));
    });
}
