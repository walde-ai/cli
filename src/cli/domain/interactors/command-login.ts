import { AuthProvider } from '@/cli/domain/ports/out/auth-provider';
import { IAuthPresenter } from '@/cli/domain/ports/presenters/i-auth-presenter';
import { CredentialsRepo } from '@/cli/domain/ports/in/credentials-repo';
import { loginSecretsFromStdin, type LoginSecrets } from '@/cli/domain/entities/login-secrets';
import { UserError } from '@/cli/domain/exceptions';
import { Login } from './Login';
import { defaultStdinReader, type StdinReader } from './command-env-set';

export interface CommandLoginOptions {
  /** Read the password from stdin (`--password-stdin`) instead of prompting for it. */
  readonly passwordStdin?: boolean;
  /** Read a second line of stdin as the new password (`--new-password-stdin`, with `--password-stdin`). */
  readonly newPasswordStdin?: boolean;
}

export const NEW_PASSWORD_STDIN_NEEDS_PASSWORD_STDIN_MESSAGE =
  '--new-password-stdin reads both passwords from stdin, so it needs --password-stdin.';

/**
 * CLI interactor for login command
 */
export class CommandLogin {
  constructor(
    private readonly authProvider: AuthProvider,
    private readonly presenter: IAuthPresenter,
    private readonly credentialsRepo: CredentialsRepo,
    private readonly stdinReader: StdinReader = defaultStdinReader
  ) {}

  /**
   * Execute the login command
   */
  async execute(username?: string, options: CommandLoginOptions = {}): Promise<void> {
    if (options.newPasswordStdin && !options.passwordStdin) {
      throw new UserError(NEW_PASSWORD_STDIN_NEEDS_PASSWORD_STDIN_MESSAGE);
    }
    const secrets: LoginSecrets = options.passwordStdin
      ? await this.readSecretsFromStdin(username, options.newPasswordStdin === true)
      : { kind: 'prompts' };

    const loginInteractor = new Login(
      this.authProvider,
      this.presenter,
      this.credentialsRepo
    );

    await loginInteractor.execute(username, secrets);
  }

  /**
   * Reads the password, and with `--new-password-stdin` the new password,
   * from stdin by the rule of `loginSecretsFromStdin`.
   */
  private async readSecretsFromStdin(username: string | undefined, newPasswordStdin: boolean): Promise<LoginSecrets> {
    if (!username) {
      throw new UserError('--password-stdin needs the user: pass --user <email>.');
    }
    if (this.stdinReader.isTTY()) {
      throw new UserError(
        '--password-stdin reads the password from stdin, which is a terminal: pipe the password, for example printf \'%s\' "$PASSWORD" | walde login --user <email> --password-stdin.',
      );
    }
    return loginSecretsFromStdin({ stdin: await this.stdinReader.readAll(), newPasswordStdin });
  }
}
