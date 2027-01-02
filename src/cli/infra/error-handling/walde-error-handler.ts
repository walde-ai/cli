import chalk from 'chalk';
import { WaldeError } from '@walde.ai/sdk';
import { accessHintOf } from '@/cli/domain/utils/access-hint';
import { printableBlock, printableJson } from '@/cli/domain/utils/terminal-text';

import { ErrorHandler } from './base-error-handler';

/**
 * Handles Walde errors by showing message and details if present
 */
export class WaldeErrorHandler extends ErrorHandler<WaldeError> {
  handle(error: WaldeError): void {
    console.error(chalk.red(printableBlock(`✗ Error: ${error.message}`, '')));
    
    const accessHint = accessHintOf(error.message);
    if (accessHint !== null) {
      console.error(`  ${accessHint}`);
    }

    if (error.details) {
      console.error(`Details: ${printableJson(error.details, 'lines')}`);
    }
    
    process.exit(1);
  }
}
