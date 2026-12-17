import { CognitoUserPool, CognitoUser, AuthenticationDetails, CognitoUserSession } from 'amazon-cognito-identity-js';
import { AuthProvider, AuthCallbacks } from '@/cli/domain/ports/out/auth-provider';
import { Credentials } from '@/cli/domain/entities/credentials';
import { UnsupportedChallengeError, type UnsupportedChallengeKind } from '@/cli/domain/exceptions';
import { WaldeAdminConfigData } from '@walde.ai/sdk';

function credentialsOf(result: CognitoUserSession): Credentials {
  return new Credentials(
    result.getAccessToken().getJwtToken(),
    result.getRefreshToken().getToken(),
    result.getIdToken().getJwtToken()
  );
}

/**
 * The refusals of the challenges the CLI does not answer. Without these
 * callbacks the Cognito library throws inside its own promise chain and
 * login waits behind the spinner forever. The library routes Cognito's
 * answer to the password change through the same challenge dispatch as the
 * first answer, so both callback objects carry them.
 */
function unsupportedChallenges(callbacks: AuthCallbacks) {
  const refuse = (kind: UnsupportedChallengeKind) => () => callbacks.onFailure(new UnsupportedChallengeError(kind));
  return {
    mfaRequired: refuse('SMS MFA'),
    totpRequired: refuse('TOTP MFA'),
    selectMFAType: refuse('MFA type selection'),
    mfaSetup: refuse('MFA setup'),
    customChallenge: refuse('custom authentication'),
  };
}

/**
 * AWS Cognito implementation of AuthProvider
 */
export class CognitoAuthProvider implements AuthProvider {
  constructor(private readonly configSettings: WaldeAdminConfigData) {}

  /**
   * Authenticate user with username and password using Cognito
   */
  public async authenticate(username: string, password: string, callbacks: AuthCallbacks): Promise<void> {
    const userPool = new CognitoUserPool({
      UserPoolId: this.configSettings.userPoolId,
      ClientId: this.configSettings.clientId
    });

    const cognitoUser = new CognitoUser({
      Username: username,
      Pool: userPool
    });

    const authenticationDetails = new AuthenticationDetails({
      Username: username,
      Password: password
    });

    cognitoUser.authenticateUser(authenticationDetails, {
      onSuccess: (result) => callbacks.onSuccess(credentialsOf(result)),
      onFailure: (err) => callbacks.onFailure(err),
      ...unsupportedChallenges(callbacks),
      newPasswordRequired: () => {
        callbacks.onNewPasswordRequired((newPassword: string) => {
          cognitoUser.completeNewPasswordChallenge(newPassword, {}, {
            onSuccess: (result) => callbacks.onSuccess(credentialsOf(result)),
            onFailure: (err) => callbacks.onFailure(err),
            ...unsupportedChallenges(callbacks),
          });
        });
      }
    });
  }
}
