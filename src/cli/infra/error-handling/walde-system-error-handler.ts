import chalk from 'chalk';
import { WaldeSystemError } from '@walde.ai/sdk';
import { printableBlock, printableJson } from '@/cli/domain/utils/terminal-text';

import { ErrorHandler } from './base-error-handler';

/**
 * Handles Walde system errors by showing message, details, and cause if present
 */
export class WaldeSystemErrorHandler extends ErrorHandler<WaldeSystemError> {
  handle(error: WaldeSystemError): void {
    console.error(chalk.red(printableBlock(`✗ Error: ${error.message}`, '')));
    
    if (error.details) {
      console.error(`Details: ${printableJson(error.details, 'lines')}`);
    }
    
    if (error.cause) {
      console.error(printableBlock(`Caused by: ${error.cause.message}`, ''));
      if (error.cause.stack) {
        console.error(printableBlock(error.cause.stack, ''));
      }
    }
    
    process.exit(1);
  }
}
