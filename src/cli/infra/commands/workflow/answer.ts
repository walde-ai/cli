import { Command } from 'commander';

import { CommandWorkflowAnswer } from '@/cli/domain/interactors/command-workflow-answer';
import { Runtime } from '@/cli/infra/runtime';

import { collect } from '../case/shared';
import { localDependenciesOf, withDevServerOptions, type LocalWorkflowDependencies, type LocalWorkflowFlags } from './skip';

export function createWorkflowAnswerCommand(deps: LocalWorkflowDependencies): Command {
  return withDevServerOptions(new Command('answer')
    .description('Answer the question of a case of walde dev, in place of the person or the agent')
    .argument('<case>', 'Number of the case, such as 8, or its id')
    .argument('[text]', 'What the person writes, one of the choices, or the JSON of an agent step', '')
    .option('--file <path>', 'A file of the answer; can be repeated, up to 10 times', collect, []))
    .action(async (named: string, text: string, flags: LocalWorkflowFlags & { readonly file: readonly string[] }) => {
      await new Runtime().run(() => new CommandWorkflowAnswer(localDependenciesOf(deps)).execute({ ...flags, case: named, text }));
    });
}
