import { UserError } from './user-error';

/** The Cognito challenges `walde login` does not answer. */
export type UnsupportedChallengeKind =
  | 'SMS MFA'
  | 'TOTP MFA'
  | 'MFA type selection'
  | 'MFA setup'
  | 'custom authentication';

/**
 * Cognito asked for a challenge the CLI does not answer, before or after a
 * new password was set. The tenant pool configures none of them, and the hub
 * answers none either, so the remedy is Walde support.
 */
export class UnsupportedChallengeError extends UserError {
  constructor(readonly kind: UnsupportedChallengeKind) {
    super(`The account asks for ${kind}, which walde login does not support. Contact Walde support.`);
    this.name = 'UnsupportedChallengeError';
  }
}
