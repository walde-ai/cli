/**
 * Authentication error codes
 */
export enum AuthErrorCode {
  INVALID_USER_OR_PASSWORD = 'INVALID_USER_OR_PASSWORD',
  NOT_CONFIRMED = 'NOT_CONFIRMED',
  GENERIC_ERROR = 'GENERIC_ERROR'
}

/**
 * What a successful sign-in did, for the lines `succeed` prints.
 */
export enum AuthSuccess {
  /** Signed in; no new password was asked for, or none was offered. */
  SIGNED_IN = 'SIGNED_IN',
  /** Cognito asked for a new password and the sign-in set it. */
  PASSWORD_CHANGED = 'PASSWORD_CHANGED',
  /** A new password was offered (`--new-password-stdin`) but Cognito did not ask for one. */
  NEW_PASSWORD_NOT_NEEDED = 'NEW_PASSWORD_NOT_NEEDED'
}

/**
 * Authentication presenter interface
 */
export interface IAuthPresenter {
  /**
   * Request username from user
   */
  requestUser(): Promise<string>;

  /**
   * Request password from user
   */
  requestPassword(): Promise<string>;

  /**
   * Request new password from user
   */
  requestNewPassword(): Promise<string>;

  /**
   * Start authentication process
   */
  start(): void;

  /**
   * Stop authentication process
   */
  stop(): void;

  /**
   * Indicate successful authentication, and whether the password changed
   */
  succeed(success: AuthSuccess): void;

  /**
   * Indicate failed authentication with error code
   */
  fail(code: AuthErrorCode, error?: Error): void;
}
