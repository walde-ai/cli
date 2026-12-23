import { WaldeCloudDeployError } from '@walde.ai/sdk';
import { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import { CliTheme } from './cli-theme';

/**
 * Push presenter that displays step-by-step timing output with inline updates
 */
export class PushPresenterV1 implements IPushPresenter {
  private currentLabel: string = '';
  /** Whether a step's label is on the current line, waiting for its outcome. */
  private stepOpen = false;

  public startStep(label: string): void {
    this.currentLabel = label;
    this.stepOpen = true;
    process.stdout.write(label);
  }

  public completeStep(elapsedMs: number): void {
    this.stepOpen = false;
    const seconds = (elapsedMs / 1000).toFixed(3);
    process.stdout.write(`\r${CliTheme.accent('✓')} ${this.currentLabel} ${CliTheme.soft(`(${seconds}s)`)}\n`);
  }

  public presentStepInfo(text: string): void {
    for (const line of text.split('\n')) {
      process.stdout.write(`  ${line}\n`);
    }
  }

  /**
   * A warning heard while a step runs (the push's notice before its deploy)
   * goes below the step's label, and the label is written again under it,
   * so the step's outcome still rewrites its own line.
   */
  public presentStepWarning(warning: string): void {
    if (this.stepOpen) {
      process.stdout.write(`\n${CliTheme.soft(`  ! ${warning}`)}\n${this.currentLabel}`);
      return;
    }
    process.stdout.write(`${CliTheme.soft(`  ! ${warning}`)}\n`);
  }

  public failStep(error: Error): void {
    this.stepOpen = false;
    process.stdout.write(`\r${CliTheme.error('✗')} ${this.currentLabel} ${CliTheme.error(error.message)}\n`);
    // A refused, failed or unconfirmed deploy names the command that reads
    // it again, with the id the error carries.
    if (error instanceof WaldeCloudDeployError && error.deployId) {
      process.stdout.write(`  Read this deploy again with: walde cloud deploy status ${error.deployId}\n`);
    }
  }

  public presentError(error: Error): void {
    console.error(CliTheme.error(`Error: ${error.message}`));
    // A reported error is a failed command, as the content presenter does.
    process.exitCode = 1;
  }
}
