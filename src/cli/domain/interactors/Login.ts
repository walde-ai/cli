import { AuthProvider } from '@/cli/domain/ports/out/auth-provider';
import { IAuthPresenter, AuthErrorCode, AuthSuccess } from '@/cli/domain/ports/presenters/i-auth-presenter';
import { CredentialsRepo } from '@/cli/domain/ports/in/credentials-repo';
import { Credentials } from '@/cli/domain/entities/credentials';
import type { LoginSecrets } from '@/cli/domain/entities/login-secrets';
import { UserError } from '@/cli/domain/exceptions';
import { describeError } from '@/cli/domain/utils/describe-error';

export const NEW_PASSWORD_REQUIRED_MESSAGE =
  'This account must set a new password before it can sign in. Pipe two lines, the password and then the new password, and pass --new-password-stdin, or run the command in a terminal.';

export const TEMPORARY_PASSWORD_EXPIRED_MESSAGE =
  'The temporary password of this account has expired, and only Walde can issue a new one. Contact Walde support to reset the password.';

export function passwordChangedSaveFailedMessage(cause: unknown): string {
  return `Password changed, but saving the credentials failed: ${describeError(cause)}. Sign in again with the new password.`;
}

/**
 * Whether a Cognito failure is the answer to an expired temporary password.
 * Cognito answers it with the code of a wrong password and its own message,
 * "Temporary password has expired and must be reset by an administrator."
 */
export function isTemporaryPasswordExpired(error: Error): boolean {
  return (error as { code?: unknown }).code === 'NotAuthorizedException'
    && /temporary password has expired/i.test(error.message);
}

/**
 * Login interactor for user authentication
 */
export class Login {
  constructor(
    private readonly authProvider: AuthProvider,
    private readonly presenter: IAuthPresenter,
    private readonly credentialsRepo: CredentialsRepo
  ) {}

  /**
   * Signs in and saves the tokens. `secrets` says where the password and,
   * when Cognito asks for one, the new password come from.
   */
  public async execute(username?: string, secrets: LoginSecrets = { kind: 'prompts' }): Promise<Credentials> {
    const user = username || await this.presenter.requestUser();
    const password = secrets.kind === 'prompts' ? await this.presenter.requestPassword() : secrets.password;

    this.presenter.start();

    return new Promise<Credentials>((resolve, reject) => {
      let settled = false;
      // Set once the new password has been handed to the provider: from then
      // on Cognito's errors belong to the password change.
      let challengeAnswered = false;

      const settle = (action: () => void) => {
        if (settled) return;
        settled = true;
        action();
      };

      // The CLI's own errors, and Cognito's answer to the password change,
      // are printed once by the error handler; the other failures of the
      // first step are reported by the presenter, as they always were.
      const failWith = (error: Error) => settle(() => {
        if (error instanceof UserError || challengeAnswered) {
          this.presenter.stop();
          reject(error);
          return;
        }
        if (isTemporaryPasswordExpired(error)) {
          this.presenter.stop();
          reject(new UserError(TEMPORARY_PASSWORD_EXPIRED_MESSAGE));
          return;
        }
        this.presenter.fail(this.mapErrorToCode(error), error);
        reject(error);
      });

      const authentication = this.authProvider.authenticate(user, password, {
        onSuccess: async (credentials: Credentials) => {
          if (settled) return;
          try {
            await this.credentialsRepo.save(credentials);
          } catch (error) {
            settle(() => {
              if (challengeAnswered) {
                this.presenter.stop();
                reject(new UserError(passwordChangedSaveFailedMessage(error), { cause: error }));
                return;
              }
              this.presenter.fail(AuthErrorCode.GENERIC_ERROR);
              reject(error);
            });
            return;
          }
          settle(() => {
            this.presenter.succeed(
              challengeAnswered
                ? AuthSuccess.PASSWORD_CHANGED
                : secrets.kind === 'passwords-stdin' ? AuthSuccess.NEW_PASSWORD_NOT_NEEDED : AuthSuccess.SIGNED_IN
            );
            resolve(credentials);
          });
        },
        onFailure: (error: Error) => failWith(error),
        onNewPasswordRequired: async (setNewPassword: (newPassword: string) => void) => {
          if (settled) return;
          if (secrets.kind === 'password-stdin') {
            failWith(new UserError(NEW_PASSWORD_REQUIRED_MESSAGE));
            return;
          }
          try {
            let newPassword: string;
            if (secrets.kind === 'passwords-stdin') {
              newPassword = secrets.newPassword;
            } else {
              // Stop the spinner while the prompt asks for the new password.
              this.presenter.stop();
              newPassword = await this.presenter.requestNewPassword();
              this.presenter.start();
            }
            challengeAnswered = true;
            // The provider reports the outcome through onSuccess / onFailure.
            setNewPassword(newPassword);
          } catch (error) {
            failWith(error instanceof Error ? error : new Error(String(error)));
          }
        }
      });
      // A provider that throws before reaching a callback (an invalid user
      // pool id) would otherwise leave this promise pending behind the
      // spinner, or crash on an unhandled rejection with a stack trace.
      authentication.catch((error: unknown) => {
        failWith(error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  /**
   * Map authentication error to appropriate error code
   */
  private mapErrorToCode(error: Error): AuthErrorCode {
    const errorCode = (error as any).code;

    switch (errorCode) {
      case 'NotAuthorizedException':
        return AuthErrorCode.INVALID_USER_OR_PASSWORD;
      case 'UserNotConfirmedException':
        return AuthErrorCode.NOT_CONFIRMED;
      default:
        return AuthErrorCode.GENERIC_ERROR;
    }
  }
}
