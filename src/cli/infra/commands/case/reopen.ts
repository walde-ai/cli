import { Command } from 'commander';

import { CommandCaseReopen } from '@/cli/domain/interactors/case/command-case-reopen';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseReopenCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('reopen')
    .description('Open a resolved case again')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .requiredOption('--reason <text>', 'Why the case is not done'))
    .action(async (named: string, flags: CaseTargetFlags & { readonly reason: string }) => {
      await runCaseCommand(() => new CommandCaseReopen(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
