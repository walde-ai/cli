import { Command } from 'commander';

import { CommandCaseSet } from '@/cli/domain/interactors/case/command-case-set';

import { collect, createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseSetFlags extends CaseTargetFlags {
  readonly title?: string;
  readonly category?: string;
  readonly tag: readonly string[];
  readonly status?: string;
  readonly reason?: string;
}

export function createCaseSetCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('set')
    .description('Change the title, category, tags or status of a case')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .option('--title <title>', 'New title')
    .option('--category <path>', 'New category, one of those the project defines')
    .option('--tag <key=value>', 'Add a tag, or replace its value; repeat for more', collect, [])
    .option('--status <status>', 'in-work, pending or escalated')
    .option('--reason <text>', 'Why the case is pending or escalated; required for both'))
    .action(async (named: string, flags: CaseSetFlags) => {
      await runCaseCommand(() => new CommandCaseSet(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
