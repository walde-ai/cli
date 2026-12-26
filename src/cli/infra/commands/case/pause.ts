import { Command } from 'commander';

import { CommandCasePause } from '@/cli/domain/interactors/case/command-case-pause';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCasePauseCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('pause')
    .description('Hold the latest run of a case at its next step')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .requiredOption('--reason <text>', 'Why the run is held, which stands on the case until you resume'))
    .action(async (named: string, flags: CaseTargetFlags & { readonly reason: string }) => {
      await runCaseCommand(() => new CommandCasePause(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
