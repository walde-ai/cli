import { Command } from 'commander';

import { CommandCaseTake } from '@/cli/domain/interactors/case/command-case-take';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseTakeCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('take')
    .description('Assign a case to yourself')
    .argument('<case>', 'Number of the case, such as 1042, or its id'))
    .action(async (named: string, flags: CaseTargetFlags) => {
      await runCaseCommand(() => new CommandCaseTake(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
