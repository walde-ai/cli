import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandChartCreate } from '@/cli/domain/interactors/command-chart-create';
import { CommandChartList } from '@/cli/domain/interactors/command-chart-list';
import { IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IChartPresenter } from '@/cli/domain/ports/presenters/i-chart-presenter';
import { Runtime } from '@/cli/infra/runtime';
import { withCommonOptions } from '../common-options';

/** What the `walde chart` and `walde account` commands need. */
export type ChartCommandDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IChartPresenter;
  projectRepository: IProjectRepository;
};

function createChartCreateCommand(deps: ChartCommandDependencies): Command {
  return new Command('create')
    .description('Scaffold a chart of accounts at dev/cloud/src/charts/<name>.ts')
    .argument('<name>', 'Chart name, which is its file name (e.g. italian-gaap)')
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (name: string, options: { targetPath?: string }) => {
      await new Runtime().run(async () => {
        await new CommandChartCreate(deps.presenter).execute({ name, targetPath: options.targetPath });
      });
    });
}

function createChartListCommand(deps: ChartCommandDependencies): Command {
  return new Command('list')
    .description('List the charts of accounts of a site')
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)')
    .action(async (options: { siteId?: string; target?: string }) => {
      await new Runtime().run(async () => {
        await new CommandChartList(
          deps.credentialsProvider,
          deps.presenter,
          new FileWorkspaceConfigRepo(),
          new ResolveTarget(deps.projectRepository),
          deps.configLoader,
        ).execute(options);
      });
    });
}

export function createChartCommandGroup(deps: ChartCommandDependencies): Command {
  const command = new Command('chart');
  command.description('Manage charts of accounts');
  command.addCommand(withCommonOptions(createChartCreateCommand(deps)));
  command.addCommand(withCommonOptions(createChartListCommand(deps)));
  return command;
}
