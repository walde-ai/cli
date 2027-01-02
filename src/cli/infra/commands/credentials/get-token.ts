import { Command } from 'commander';
import { CredentialsProvider } from '@walde.ai/sdk';
import { CommandGetToken } from '@/cli/domain/interactors/command-get-token';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICredentialsPresenterV1 } from '@/cli/domain/ports/presenters/i-credentials-presenter-v1';
import { Runtime } from '@/cli/infra/runtime';
import { getStageFromCommand } from '../common-options';

export type CredentialsGetTokenDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: ICredentialsPresenterV1;
};

/**
 * Creates the credentials get-token command
 */
export function createGetTokenCommand(deps: CredentialsGetTokenDependencies): Command {
  const command = new Command('get-token');

  command
    .description('Get ID token')
    .action(async (_options: object, command: Command) => {
      await executeGetToken(deps, getStageFromCommand(command));
    });

  return command;
}

/**
 * Execute the get token command
 */
async function executeGetToken(deps: CredentialsGetTokenDependencies, stage: string | undefined): Promise<void> {
  const runtime = new Runtime();
  await runtime.run(async () => {
    const interactor = new CommandGetToken(deps.credentialsProvider, deps.configLoader, deps.presenter);
    await interactor.execute(stage);
  });
}
