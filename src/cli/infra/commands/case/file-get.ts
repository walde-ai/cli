import { Command } from 'commander';

import { CommandCaseFileGet } from '@/cli/domain/interactors/case/command-case-file-get';

import { createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

export function createCaseFileGetCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('get')
    .description('Print what is known about a file, or save it with --out')
    .argument('<case>', 'Number of the case, such as 1042, or its id')
    .argument('<fileId>', 'Id of the file, from walde case file list')
    .option('--out <path>', 'Save the file at this path, where nothing may be yet'))
    .action(async (named: string, fileId: string, flags: CaseTargetFlags & { readonly out?: string }) => {
      await runCaseCommand(() => new CommandCaseFileGet(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, case: named, fileId }));
    });
}
