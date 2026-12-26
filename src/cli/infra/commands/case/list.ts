import { Command } from 'commander';

import { CommandCaseList } from '@/cli/domain/interactors/case/command-case-list';

import { getStageFromCommand } from '../common-options';
import { collect, createCaseCommandFlow, runCaseCommand, withCaseTargetOptions, type CaseCommandGroupDependencies, type CaseTargetFlags } from './shared';

interface CaseListFlags extends CaseTargetFlags {
  readonly status: readonly string[];
  readonly category?: string;
  readonly tag: readonly string[];
  readonly workflow?: string;
  readonly assignee?: string;
  readonly limit?: string;
  readonly cursor?: string;
  readonly json: boolean;
}

export function createCaseListCommand(deps: CaseCommandGroupDependencies): Command {
  return withCaseTargetOptions(new Command('list')
    .description('List the cases of a site, the latest change first')
    .option('--status <status>', 'open, in-work, pending, escalated or resolved; repeat for more', collect, [])
    .option('--category <path>', 'Cases of this category and of those below it')
    .option('--tag <key=value>', 'Cases with this tag; repeat for more, and all of them must match', collect, [])
    .option('--workflow <name>', 'Cases whose latest run is of this workflow')
    .option('--assignee <user>', 'me, a user id, or <pool>:<user id>')
    .option('--limit <n>', 'Cases to print, from 1 to 100 (default: 50)')
    .option('--cursor <cursor>', 'Continue from the cursor a list printed')
    .option('--json', 'Print { "items": [...], "nextCursor": "" }', false))
    .action(async (flags: CaseListFlags, command: Command) => {
      await runCaseCommand(() => new CommandCaseList(createCaseCommandFlow(deps), deps.presenter).execute({ ...flags, stage: getStageFromCommand(command) }));
    });
}
