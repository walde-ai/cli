import { WaldeError, WaldeNetworkError } from '@walde.ai/sdk';

/** Whether the same request can succeed in a moment: the platform was not reached, was asked too often, or failed itself. */
export function canSucceedLater(error: unknown): boolean {
  if (error instanceof WaldeNetworkError) {
    return true;
  }
  const status = error instanceof WaldeError ? error.details?.statusCode : undefined;
  return typeof status === 'number' && (status === 429 || status >= 500);
}
