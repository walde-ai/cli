import { WaldeUnexpectedError } from '@walde.ai/sdk';
import { printableBlock } from '@/cli/domain/utils/terminal-text';

import { ErrorHandler } from './base-error-handler';

/**
 * Handles unexpected errors by showing message and cause details
 */
export class UnexpectedErrorHandler extends ErrorHandler<WaldeUnexpectedError> {
  handle(error: WaldeUnexpectedError): void {
    console.error(printableBlock(`${error.message}`, ''));
    
    if (error.cause) {
      console.error(printableBlock(`Caused by: ${error.cause.message}`, ''));
      if (error.cause.stack) {
        console.error(printableBlock(error.cause.stack, ''));
      }
    }
    process.exit(1);
  }
}
