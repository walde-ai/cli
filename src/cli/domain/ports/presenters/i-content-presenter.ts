import { Content } from '@walde.ai/sdk';
import type { ContentLocaleSource } from '@/cli/domain/interactors/resolve-content-locale';

/**
 * The restored content identity `walde content restore` shows: the post's
 * id, name, key, and the state the restore put it back to.
 */
export interface RestoredContentView {
  id: string;
  name: string;
  key: string;
  state: string;
}

/**
 * Content presenter interface
 */
export interface IContentPresenter {
  /**
   * Start loading indicator
   */
  startLoading(message: string): void;

  /**
   * Stop loading indicator
   */
  stopLoading(): void;

  /**
   * Present list of contents
   */
  presentContents(contents: Content[]): void;

  /**
   * Start progress tracking for bulk operations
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
   * Show content push success
   */
  showContentPushed(contentKey: string): void;

  /**
   * Show content push error
   */
  showContentError(contentKey: string, error: Error): void;

  /**
   * Show push summary
   */
  showPushSummary(successCount: number, errorCount: number): void;

  /**
   * Show error
   */
  showError(message: string): void;

  /**
   * Show a non-fatal warning message
   */
  showWarning(message: string): void;

  /**
   * Show the inline publish result: the content identity.
   */
  showPublished(contentId: string, key: string): void;

  /**
   * Show the soft-delete result: the deleted content id, with the hint
   * that `walde content restore` brings it back.
   */
  showDeleted(contentId: string): void;

  /**
   * Show the restore result: the restored content identity.
   */
  showRestored(content: RestoredContentView): void;

  /**
   * Announce the locale a content command publishes in, and where it came
   * from, before anything is published.
   */
  showPublishingLocale(locale: string, source: ContentLocaleSource): void;
}
