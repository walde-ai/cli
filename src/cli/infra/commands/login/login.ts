import { Command } from 'commander';
import { CommandLogin, type CommandLoginOptions } from '@/cli/domain/interactors/command-login';
import { IAuthPresenter } from '@/cli/domain/ports/presenters/i-auth-presenter';
import { ICredentialsRepoFactory } from '@/cli/domain/ports/in/i-credentials-repo-factory';
import { CognitoAuthProvider } from '@/cli/infra/adapters/out/cognito-auth-provider';
import { ConfigLoaderFactory } from '@/cli/infra/factories/index';
import { Runtime } from '@/cli/infra/runtime';

export type LoginDependencies = {
  configLoaderFactory: { Create: () => any };
  presenter: IAuthPresenter;
  credentialsRepoFactory: ICredentialsRepoFactory;
};

/**
 * Creates the login command
 */
export function createLoginCommand(deps: LoginDependencies): Command {
  const command = new Command('login');
  
  command
    .description('Authenticate with AWS Cognito')
    .option('--user <user>', 'Username for authentication')
    .option('--password-stdin', 'Read the password from stdin instead of prompting (requires --user)')
    .option('--new-password-stdin', 'Read two lines from stdin, the password and the new password, for an account that must set one (requires --password-stdin)')
    .action(async (options: { user?: string; passwordStdin?: boolean; newPasswordStdin?: boolean }) => {
      await executeLogin(deps, options.user, {
        passwordStdin: options.passwordStdin === true,
        newPasswordStdin: options.newPasswordStdin === true
      });
    });

  return command;
}

/**
 * Execute the login command
 */
async function executeLogin(deps: LoginDependencies, username: string | undefined, options: CommandLoginOptions): Promise<void> {
  const runtime = new Runtime();
  await runtime.run(async () => {
    const configLoader = deps.configLoaderFactory.Create();
    const config = await configLoader.execute();
    const authProvider = new CognitoAuthProvider(config.settings);
    const credentialsRepo = deps.credentialsRepoFactory.create();
    
    const commandLogin = new CommandLogin(
      authProvider,
      deps.presenter,
      credentialsRepo
    );

    await commandLogin.execute(username, options);
  });
}
