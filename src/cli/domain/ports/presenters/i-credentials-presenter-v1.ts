import { ParsedCredentials } from '@/cli/domain/ports/out/credential-parser';

/**
 * Presenter interface for credential operations
 */
export interface ICredentialsPresenterV1 {
  /**
   * Display parsed credentials to user
   */
  displayCredentials(parsedCredentials: ParsedCredentials): void;

  /**
   * Nobody has signed in on this stage
   */
  displayNoCredentials(loginCommand: string): void;

  /**
   * The sign-in is stored, and its tokens cannot be renewed any more
   */
  displaySignInOver(loginCommand: string): void;

  /**
   * The sign-in is stored, and this renewal of its token failed
   */
  displayNotRenewed(reason: string): void;

  /**
   * Start loading indicator for refresh operation
   */
  startRefreshLoading(): void;

  /**
   * Stop loading, before a failure is shown
   */
  stopRefreshLoading(): void;

  /**
   * Stop loading and show success message for refresh
   */
  showRefreshSuccess(): void;

  /**
   * Stop loading and show error message for refresh
   */
  showRefreshError(errorMessage: string): void;
}
