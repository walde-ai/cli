import { Command } from 'commander';

import { type CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandWorkflowStart } from '@/cli/domain/interactors/command-workflow-start';
import { type IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';
import type { IWorkflowPresenter } from '@/cli/domain/ports/presenters/i-workflow-presenter';
import { createLocalCaseTargets } from '@/cli/infra/factories/local-case-targets-factory';
import { Runtime } from '@/cli/infra/runtime';

import { withCaseTargetOptions, type CaseTargetFlags } from '../case/shared';

export type WorkflowStartDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IWorkflowPresenter;
  projectRepository: IProjectRepository;
  clock: IWaitClock;
};

interface WorkflowStartOptions extends CaseTargetFlags {
  state?: string;
  stateFile?: string;
  intent?: string;
  title?: string;
  requester?: string;
  requestId?: string;
  trigger?: string;
  data?: string;
  json?: boolean;
}

export function createWorkflowStartCommand(deps: WorkflowStartDependencies): Command {
  return withCaseTargetOptions(new Command('start')
    .description('Start a run of a workflow, on a new case')
    .argument('<workflow>', 'The name of the workflow')
    .option('--state <json>', 'The state the run begins with, a JSON object (default: {})')
    .option('--state-file <path>', 'Path to a JSON file that holds the state')
    .option('--intent <text>', 'What the case is about')
    .option('--title <text>', 'The title of the case')
    .option('--requester <identifier>', 'Who asked, a person outside of Walde, such as an email address')
    .option('--request-id <id>', 'Makes the start safe to repeat: the same id answers the first run')
    .option('--trigger <id>', 'With --local, start the run as this schedule, WhatsApp command or conversation would')
    .option('--data <json>', 'With --trigger, fields of the WhatsApp message or the conversation as a JSON object')
    .option('--json', 'Print the run and its case as JSON'))
    .action(async (workflow: string, options: WorkflowStartOptions) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        const { projectRepository, clock, ...dependencies } = deps;
        const interactor = new CommandWorkflowStart({
          ...dependencies,
          workspaceConfigRepo: new FileWorkspaceConfigRepo(),
          resolveTarget: new ResolveTarget(projectRepository),
          localTargets: createLocalCaseTargets(clock),
        });
        await interactor.execute({ workflow, ...options });
      });
    });
}
