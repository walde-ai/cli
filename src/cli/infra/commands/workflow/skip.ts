import { Command } from 'commander';

import { LOCAL_DEV_SERVER_PORT } from '@walde.ai/sdk';

import { CommandWorkflowSkip } from '@/cli/domain/interactors/command-workflow-skip';
import type { LocalWorkflowCommandDependencies } from '@/cli/domain/interactors/local-workflow-command';
import type { IWaitClock } from '@/cli/domain/ports/out/wait-clock';
import type { IWorkflowPresenter } from '@/cli/domain/ports/presenters/i-workflow-presenter';
import { createLocalCaseTargets } from '@/cli/infra/factories/local-case-targets-factory';
import { Runtime } from '@/cli/infra/runtime';

import { parsePort } from '../parse-port';

export interface LocalWorkflowDependencies {
  readonly presenter: IWorkflowPresenter;
  readonly clock: IWaitClock;
}

export interface LocalWorkflowFlags {
  readonly targetPath?: string;
  readonly port?: number;
}

export function withDevServerOptions(command: Command): Command {
  return command
    .option('--target-path <dir>', 'The project directory (default: the nearest one)')
    .option('--port <port>', `The port of walde dev (default: ${LOCAL_DEV_SERVER_PORT})`, parsePort);
}

export function localDependenciesOf({ presenter, clock }: LocalWorkflowDependencies): LocalWorkflowCommandDependencies {
  return { presenter, targets: createLocalCaseTargets(clock) };
}

export function createWorkflowSkipCommand(deps: LocalWorkflowDependencies): Command {
  return withDevServerOptions(new Command('skip')
    .description('End the wait of a case of walde dev now')
    .argument('<case>', 'Number of the case, such as 8, or its id')
    .option('--timeout', 'Let the time limit of a callback or a question pass', false))
    .action(async (named: string, flags: LocalWorkflowFlags & { readonly timeout: boolean }) => {
      await new Runtime().run(() => new CommandWorkflowSkip(localDependenciesOf(deps)).execute({ ...flags, case: named }));
    });
}
