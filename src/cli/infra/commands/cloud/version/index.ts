import { Command } from 'commander';

import { CommandCloudVersionBlock } from '@/cli/domain/interactors/command-cloud-version-block';
import { CommandCloudVersionList } from '@/cli/domain/interactors/command-cloud-version-list';
import { CommandCloudVersionRelease } from '@/cli/domain/interactors/command-cloud-version-release';
import { CommandCloudVersionRuns } from '@/cli/domain/interactors/command-cloud-version-runs';
import { CommandCloudVersionUnblock } from '@/cli/domain/interactors/command-cloud-version-unblock';
import type { ICloudVersionPresenter } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';

import { createSiteCommandFlow, runCaseCommand, withSiteTargetOptions, type CaseTargetFlags, type SiteCommandFlowDependencies } from '../../case/shared';
import { getStageFromCommand, withCommonOptions } from '../../common-options';

export type CloudVersionCommandGroupDependencies = Omit<SiteCommandFlowDependencies, 'presenter'> & {
  readonly presenter: ICloudVersionPresenter;
};

const VERSION_ARGUMENT = 'The version, such as create-order@7, or agent:support@14';

export function createCloudVersionCommandGroup(deps: CloudVersionCommandGroupDependencies): Command {
  return new Command('version')
    .description('Block versions of the code that workflow steps run, and continue the runs that a block paused')
    .addCommand(withCommonOptions(createListCommand(deps)))
    .addCommand(withCommonOptions(createBlockCommand(deps)))
    .addCommand(withCommonOptions(createUnblockCommand(deps)))
    .addCommand(withCommonOptions(createRunsCommand(deps)))
    .addCommand(withCommonOptions(createReleaseCommand(deps)));
}

function createListCommand(deps: CloudVersionCommandGroupDependencies): Command {
  return withSiteTargetOptions(new Command('list')
    .description('List the versions of tasks and agents that a workflow step can run')
    .argument('[name]', 'Only the versions of this task or agent')
    .option('--blocked', 'Only blocked versions, with those whose code was deleted since', false)
    .option('--json', 'Print { "items": [...] }', false))
    .action(async (name: string | undefined, flags: CaseTargetFlags & { readonly blocked: boolean; readonly json: boolean }) => {
      await runCaseCommand(() => new CommandCloudVersionList(createSiteCommandFlow(deps), deps.presenter).execute({ ...flags, name }));
    });
}

function createBlockCommand(deps: CloudVersionCommandGroupDependencies): Command {
  return withSiteTargetOptions(new Command('block')
    .description('Start no workflow step on a version from now on, and pause the runs that reach it')
    .argument('<version>', VERSION_ARGUMENT)
    .requiredOption('--reason <text>', 'Why, in one line of at most 300 characters. It stands on the case of every run that is paused'))
    .action(async (version: string, flags: CaseTargetFlags & { readonly reason: string }, command: Command) => {
      await runCaseCommand(() => new CommandCloudVersionBlock(createSiteCommandFlow(deps), deps.presenter).execute({ ...flags, version, stage: getStageFromCommand(command) }));
    });
}

function createUnblockCommand(deps: CloudVersionCommandGroupDependencies): Command {
  return withSiteTargetOptions(new Command('unblock')
    .description('Take the block of a version back. The runs that it paused stay paused')
    .argument('<version>', VERSION_ARGUMENT))
    .action(async (version: string, flags: CaseTargetFlags, command: Command) => {
      await runCaseCommand(() => new CommandCloudVersionUnblock(createSiteCommandFlow(deps), deps.presenter).execute({ ...flags, version, stage: getStageFromCommand(command) }));
    });
}

function createRunsCommand(deps: CloudVersionCommandGroupDependencies): Command {
  return withSiteTargetOptions(new Command('runs')
    .description('List the runs that are paused because of a version')
    .argument('<version>', VERSION_ARGUMENT)
    .option('--json', 'Print { "items": [...] }', false))
    .action(async (version: string, flags: CaseTargetFlags & { readonly json: boolean }) => {
      await runCaseCommand(() => new CommandCloudVersionRuns(createSiteCommandFlow(deps), deps.presenter).execute({ ...flags, version }));
    });
}

function createReleaseCommand(deps: CloudVersionCommandGroupDependencies): Command {
  return withSiteTargetOptions(new Command('release')
    .description('Continue the runs that a version paused')
    .argument('<version>', VERSION_ARGUMENT)
    .option('--move', 'Move each run to the current version of its workflow first', false)
    .option('--resume', 'Continue each run on the version it has, after the block was taken back', false)
    .option('--confirm', 'Move the runs without asking', false))
    .action(async (version: string, flags: CaseTargetFlags & { readonly move: boolean; readonly resume: boolean; readonly confirm: boolean }, command: Command) => {
      await runCaseCommand(() => new CommandCloudVersionRelease(createSiteCommandFlow(deps), deps.presenter).execute({ ...flags, version, stage: getStageFromCommand(command) }));
    });
}
