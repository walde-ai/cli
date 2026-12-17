/**
 * Asset presenter interface
 */
export interface IAssetPresenter {
  /**
   * One entry of the site's asset manifest as presented by `asset list`.
   */
  showManifest(entries: Array<{ key: string; size: number; lastModified: string }>, basePath: string): void;

  /**
   * Show the delete result naming the removed key.
   */
  showDeleted(key: string): void;
  showNothingToDelete(key: string): void;

  /**
   * Show the rename result naming the old and new keys.
   */
  showRenamed(oldKey: string, newKey: string): void;

  /**
   * Ask the tenant to confirm deleting the named asset.
   */
  requestDeleteConfirmation(key: string): Promise<boolean>;

  /**
   * Report that the deletion was cancelled by the tenant.
   */
  presentDeletionCancelled(): void;

  /**
   * Start loading indicator
   */
  startLoading(message: string): void;

  /**
   * Stop loading indicator
   */
  stopLoading(): void;

  /**
   * Show asset push starting message
   */
  showStarting(folderPath: string): void;

  /**
   * Start progress tracking for asset upload
   */
  startProgress(total: number): void;

  /**
   * Update progress with current item
   */
  updateProgress(current: number, item: string): void;

  /**
   * Stop progress tracking
   */
  stopProgress(): void;

  /**
   * Show file upload success
   */
  showFileUploaded(fileName: string): void;

  /**
   * Show file upload error
   */
  showFileError(fileName: string, error: Error): void;

  /**
   * Show upload summary
   */
  showUploadSummary(successCount: number, errorCount: number): void;

  /**
   * Show error
   */
  showError(message: string): void;

  /**
   * Show a non-fatal warning message
   */
  showWarning(message: string): void;
}
