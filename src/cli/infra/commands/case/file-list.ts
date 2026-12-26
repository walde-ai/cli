import { Command } from 'commander';

import { CommandCaseFileList } from '@/cli/domain/interactors/case/command-case-file-list';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseFileListCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('list')
    .description('List the files of a case')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .option('--json', 'Print { "items": [...] }', false))
    .action(async (named: string, flags: CaseTargetFlags & { readonly json: boolean }) => {
      await runCaseCommand(() => new CommandCaseFileList(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named }));
    });
}
