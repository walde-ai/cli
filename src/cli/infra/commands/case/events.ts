import { Command } from 'commander';

import { CommandCaseEvents } from '@/cli/domain/interactors/case/command-case-events';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseEventsFlags extends CaseTargetFlags {
  readonly channel?: string;
  readonly follow: boolean;
  readonly json: boolean;
}

export function createCaseEventsCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('events')
    .description('Print what happened on a case, the oldest event first')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .option('--channel <channel>', 'Only the events of activity or worklog')
    .option('--follow', 'Keep printing new events until Ctrl+C', false)
    .option('--json', 'Print { "items": [...] }, or with --follow one event per line', false))
    .action(async (named: string, flags: CaseEventsFlags) => {
      const { presenter, clock } = deps;
      await runCaseCommand(() => new CommandCaseEvents({ command: createCaseCommandFlow(deps), presenter, clock }).execute({ ...flags, case: named }));
    });
}
