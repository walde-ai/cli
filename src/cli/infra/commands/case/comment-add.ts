import { Command } from 'commander';

import { CommandCaseCommentAdd } from '@/cli/domain/interactors/case/command-case-comment-add';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseCommentAddCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('add')
    .description('Write a comment on a case')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .argument('<text>', 'The comment; put -- before a text that starts with a dash')
    .option('--kind <kind>', 'note, decision or problem (default: note)'))
    .action(async (named: string, text: string, flags: CaseTargetFlags & { readonly kind?: string }) => {
      await runCaseCommand(() => new CommandCaseCommentAdd(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named, text }));
    });
}
