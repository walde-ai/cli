import type { Result, WaldeError } from '@walde.ai/sdk';

/** The value of a chain that was resolved, or its error thrown for the runner to print. */
export function valueOf<T>(result: Result<T, WaldeError>): T {
  if (result.isErr()) {
    throw result.unwrapErr();
  }
  return result.unwrap();
}
