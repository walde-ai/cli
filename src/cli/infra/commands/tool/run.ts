import { LOCAL_DEV_SERVER_PORT } from '@walde.ai/sdk';
import { Command } from 'commander';

import { CommandToolRun } from '@/cli/domain/interactors/command-tool-run';
import type { IToolPresenter } from '@/cli/domain/ports/presenters/i-tool-presenter';
import { ToolPresenterJson } from '@/cli/infra/presenters/tool-presenter-json';
import { ToolPresenterV1 } from '@/cli/infra/presenters/tool-presenter-v1';
import { Runtime } from '@/cli/infra/runtime';

export type ToolRunDependencies = Record<string, never>;

export function createToolRunCommand(_deps: ToolRunDependencies): Command {
  return new Command('run')
    .description('Run one agent tool in the running walde dev, without an agent and without a model')
    .argument('<tool>', 'The name of the tool (its file\'s name, e.g. get-order)')
    .requiredOption('--data <json>', 'The input of the tool, as the model would send it')
    .option('--person <json>', 'The person of the run: {"email":"...","name":"...","language":"..."}, with "user":{"scope":"pool","pool":"...","userId":"..."} for a user of a user pool (nobody by default)')
    .option('--port <port>', `The port walde dev serves on (${LOCAL_DEV_SERVER_PORT})`, Number, LOCAL_DEV_SERVER_PORT)
    .option('--format <format>', 'Output format: text or json', 'text')
    .action(async (tool: string, options: { data: string; person?: string; port: number; format: string }) => {
      await new Runtime().run(async () => {
        await new CommandToolRun(selectPresenter(options.format)).execute({
          toolName: tool,
          data: options.data,
          ...(options.person !== undefined ? { person: options.person } : {}),
          port: options.port,
        });
      });
    });
}

function selectPresenter(format: string): IToolPresenter {
  if (format === 'json') {
    return new ToolPresenterJson();
  }
  if (format !== 'text') {
    throw new Error(`Unknown output format "${format}"; use text or json.`);
  }
  return new ToolPresenterV1();
}
