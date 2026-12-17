import { IAssetPresenter } from '@/cli/domain/ports/presenters/i-asset-presenter';
import { ISpinnerComponent } from '@/cli/domain/ports/presenters/components/i-spinner-component';
import { IProgressComponent } from '@/cli/domain/ports/presenters/components/i-progress-component';
import { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { PresenterConfig } from '@/cli/domain/ports/presenters/presenter-config';
import { CliTheme } from './cli-theme';

/**
 * Asset presenter implementation using component composition
 */
export class AssetPresenterV1 implements IAssetPresenter {
  public showManifest(entries: Array<{ key: string; size: number; lastModified: string }>, basePath: string): void {
    console.log(`Assets (served under ${basePath}):`);
    if (entries.length === 0) {
      console.log('  (no assets)');
      console.log();
      return;
    }
    for (const entry of entries) {
      const lastModified = entry.lastModified ?? '';
      console.log(`  ${entry.key}\t${entry.size}\t${lastModified}`);
    }
    console.log();
  }

  public showDeleted(key: string): void {
    console.log(`✓ Deleted asset '${key}'`);
  }

  public showNothingToDelete(key: string): void {
    console.log(CliTheme.soft(`No asset '${key}' on this site; nothing to delete.`));
  }

  public showRenamed(oldKey: string, newKey: string): void {
    console.log(`✓ Renamed asset '${oldKey}' to '${newKey}'`);
  }

  public async requestDeleteConfirmation(key: string): Promise<boolean> {
    return this.prompt.confirm(`Are you sure you want to delete asset '${key}'? This cannot be undone.`, false, { skipFlag: '--confirm' });
  }

  public presentDeletionCancelled(): void {
    console.log('Asset deletion cancelled.');
  }
  private errors: Array<{ fileName: string; error: Error }> = [];

  constructor(
    private readonly spinner: ISpinnerComponent,
    private readonly progress: IProgressComponent,
    private readonly prompt: IPromptComponent,
    private readonly config: PresenterConfig
  ) {}

  public startLoading(message: string): void {
    this.spinner.start(message);
  }

  public stopLoading(): void {
    this.spinner.stop();
  }

  public showStarting(folderPath: string): void {
    console.log(CliTheme.body(`Starting asset upload from ${CliTheme.accent(folderPath)}`));
  }

  public startProgress(total: number): void {
    this.progress.start(total);
  }

  public updateProgress(current: number, item: string): void {
    this.progress.update(current, item);
  }

  public stopProgress(): void {
    this.progress.stop();
  }

  public showFileUploaded(fileName: string): void {
    // Progress component handles the display
  }

  public showFileError(fileName: string, error: Error): void {
    this.errors.push({ fileName, error });
  }

  public showUploadSummary(successCount: number, errorCount: number): void {
    if (successCount === 0 && errorCount === 0) {
      console.log(CliTheme.soft('! No files found to upload'));
      return;
    }

    if (errorCount === 0) {
      console.log(CliTheme.accent(`✓ Successfully uploaded all ${successCount} files`));
    } else {
      console.log(CliTheme.soft(`! Upload completed: ${successCount} successful, ${errorCount} failed`));
    }

    if (errorCount > 0) {
      // A partial upload is a failed upload.
      process.exitCode = 1;
      console.log();
      console.log(CliTheme.error('✗ Failed uploads:'));
      for (const { fileName, error } of this.errors) {
        console.log(CliTheme.error(`  • ${fileName}: ${error.message}`));
      }
    }
  }

  public showError(message: string): void {
    console.error(CliTheme.error(`✗ ${message}`));
    // A reported error is a failed command: exit 1 once the command returns.
    process.exitCode = 1;
  }

  public showWarning(message: string): void {
    console.log(CliTheme.soft(`! ${message}`));
  }
}
