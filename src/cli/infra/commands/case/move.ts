import { Command } from 'commander';

import { CommandCaseMove } from '@/cli/domain/interactors/case/command-case-move';

import { getStageFromCommand } from '../common-options';
import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseMoveFlags extends CaseTargetFlags {
  readonly resume: boolean;
  readonly confirm: boolean;
}

export function createCaseMoveCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('move')
    .description('Move the paused run of a case to the current version of its workflow')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .option('--resume', 'Continue the run after the move', false)
    .option('--confirm', 'Move the run without asking', false))
    .action(async (named: string, flags: CaseMoveFlags, command: Command) => {
      await runCaseCommand(() => new CommandCaseMove(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named, stage: getStageFromCommand(command) }));
    });
}
