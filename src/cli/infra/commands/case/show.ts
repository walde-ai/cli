import { Command } from 'commander';

import { CommandCaseShow } from '@/cli/domain/interactors/case/command-case-show';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseShowCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('show')
    .description('Show a case and its latest run')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .option('--json', 'Print { "case": {...}, "execution": {...} }', false))
    .action(async (named: string, flags: CaseTargetFlags & { readonly json: boolean }) => {
      await runCaseCommand(() => new CommandCaseShow(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
