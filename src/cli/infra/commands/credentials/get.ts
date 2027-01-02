import { Command } from 'commander';
import { CredentialsProvider } from '@walde.ai/sdk';
import { CommandGetCredentials } from '@/cli/domain/interactors/command-get-credentials';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { CredentialParser } from '@/cli/domain/ports/out/credential-parser';
import { ICredentialsPresenterV1 } from '@/cli/domain/ports/presenters/i-credentials-presenter-v1';
import { Runtime } from '@/cli/infra/runtime';
import { getStageFromCommand } from '../common-options';

export type CredentialsGetDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  credentialParser: CredentialParser;
  presenter: ICredentialsPresenterV1;
};

/**
 * Creates the credentials get command
 */
export function createGetCommand(deps: CredentialsGetDependencies): Command {
  const command = new Command('get');
  
  command
    .description('Display current credentials information')
    .action(async (_options: object, command: Command) => {
      await executeGetCredentials(deps, getStageFromCommand(command));
    });

  return command;
}

/**
 * Execute the get credentials command
 */
async function executeGetCredentials(deps: CredentialsGetDependencies, stage: string | undefined): Promise<void> {
  const runtime = new Runtime();
  await runtime.run(async () => {
    const interactor = new CommandGetCredentials(
      deps.credentialsProvider,
      deps.configLoader,
      deps.credentialParser,
      deps.presenter
    );

    await interactor.execute(stage);
  });
}
