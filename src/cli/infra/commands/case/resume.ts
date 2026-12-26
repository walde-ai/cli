import { Command } from 'commander';

import { CommandCaseResume } from '@/cli/domain/interactors/case/command-case-resume';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseResumeCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('resume')
    .description('Let the latest run of a case go on after a pause; a step with a blocked version pauses it again')
    .argument('<case>', 'Number of the case, such as 1042, or its id'))
    .action(async (named: string, flags: CaseTargetFlags) => {
      await runCaseCommand(() => new CommandCaseResume(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
