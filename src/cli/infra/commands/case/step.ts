import { Command } from 'commander';

import { CommandCaseStep } from '@/cli/domain/interactors/case/command-case-step';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseStepFlags extends CaseTargetFlags {
  readonly attempt?: string;
  readonly run?: string;
  readonly json: boolean;
}

export function createCaseStepCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('step')
    .description('Show what a step of a run received and answered')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .argument('<step>', 'Key of the step in the workflow')
    .option('--attempt <n>', 'Number of the attempt, or <visit>.<item>.<attempt> (default: the last one)')
    .option('--run <runId>', 'Id of an earlier run (default: the latest one)')
    .option('--json', 'Print { "attempts": [...], "attempt": {...}, "input": ..., "output": ... }', false))
    .action(async (named: string, step: string, flags: CaseStepFlags) => {
      await runCaseCommand(() => new CommandCaseStep(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named, step }));
    });
}
