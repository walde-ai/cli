import { Command } from 'commander';

import { CommandCaseStart } from '@/cli/domain/interactors/case/command-case-start';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseStartFlags extends CaseTargetFlags {
  readonly workflow: string;
  readonly state?: string;
  readonly stateFile?: string;
  readonly requestId?: string;
  readonly json: boolean;
}

export function createCaseStartCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('start')
    .description('Start another run on a case that has no active one')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .requiredOption('--workflow <name>', 'The name of the workflow')
    .option('--state <json>', 'The state the run begins with, a JSON object (default: {})')
    .option('--state-file <path>', 'Path to a JSON file that holds the state')
    .option('--request-id <id>', 'Makes the start safe to repeat: the same id answers the first run')
    .option('--json', 'Print the run and its case as JSON', false))
    .action(async (named: string, flags: CaseStartFlags) => {
      await runCaseCommand(() => new CommandCaseStart(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
