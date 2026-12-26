import { Command } from 'commander';

import { CommandCaseFileAdd } from '@/cli/domain/interactors/case/command-case-file-add';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseFileAddCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('add')
    .description('Attach a file from disk to a case')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .argument('<path>', 'File on disk')
    .option('--content-type <contentType>', 'Content type; derived from the extension when omitted'))
    .action(async (named: string, path: string, flags: CaseTargetFlags & { readonly contentType?: string }) => {
      await runCaseCommand(() => new CommandCaseFileAdd(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named, path }));
    });
}
