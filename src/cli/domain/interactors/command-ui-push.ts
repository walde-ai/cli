import { MakeWaldeAdmin, MakeWaldeWorkspace, WaldeUploadError } from '@walde.ai/sdk';
import { CredentialsProvider } from '@walde.ai/sdk';
import { IUiPresenter } from '@/cli/domain/ports/presenters/i-ui-presenter';
import { WorkspaceConfigRepo } from '@walde.ai/sdk';
import { ResolveTarget } from './resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { resolve } from 'path';
import { stat } from 'fs/promises';
import { UserError } from '@/cli/domain/exceptions';
import { ProjectWorkspaceConfig } from '@walde.ai/sdk';
import { renderLeftOut } from './render-left-out';
import { renderSourceFolder } from './render-source-folder';
import { describeError } from '@/cli/domain/utils/describe-error';

/**
 * Command interactor for UI push operations
 */
export class CommandUiPush {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IUiPresenter,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute(options: { path?: string; siteId?: string; target?: string; noCacheInvalidation?: boolean }): Promise<void> {
    try {
      let uiPath: string;
      let workspaceConfig: ProjectWorkspaceConfig | undefined;
      // `undefined` with --site-id, which publishes a folder on its own: no link may leave it.
      let workspaceRoot: string | undefined;

      if (options.siteId) {
        if (!options.path) {
          throw new UserError('--path is required when using --site-id without a workspace');
        }
        uiPath = options.path;
      } else {
        const result = await this.workspaceConfigRepo.findWorkspaceWithRoot();
        if (!result) {
          throw new UserError('No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.');
        }
        workspaceConfig = result.config;
        workspaceRoot = result.rootPath;
        uiPath = options.path ?? resolve(workspaceRoot, workspaceConfig.ui.workingDirectory, workspaceConfig.ui.distFolder);
      }

      const resolvedUiPath = resolve(uiPath);
      const stats = await stat(resolvedUiPath).catch(() => undefined);
      if (stats === undefined) {
        throw new UserError(`UI path ${uiPath} does not exist`);
      }
      if (!stats.isDirectory()) {
        throw new UserError(`UI path ${uiPath} is not a directory`);
      }

      const { siteId } = await this.resolveTarget.execute({
        siteIdOption: options.siteId,
        targetOption: options.target,
        workspaceConfig
      });

      this.presenter.showStarting(uiPath);

      const builtUi = { path: resolvedUiPath, ...(workspaceRoot !== undefined ? { workspaceRoot } : {}) };
      const uiCheck = await MakeWaldeWorkspace().checkBuiltUi(builtUi).resolve();
      if (uiCheck.isErr()) {
        this.presenter.showError(describeError(uiCheck.unwrapErr()));
        return;
      }
      const sourceWarning = renderSourceFolder(uiPath, uiCheck.unwrap().sourceMarkers);
      if (sourceWarning.length > 0) {
        this.presenter.showWarning(sourceWarning);
      }
      
      const config = await this.configLoader.execute();
      
      const walde = MakeWaldeAdmin({ 
        credentialsProvider: this.credentialsProvider, 
        endpoint: config.settings.endpoint,
        clientId: config.settings.clientId,
        region: config.settings.region,
        s3ClientFactory: config.s3ClientFactory
      });
      
      this.presenter.startLoading('Preparing to upload...');

      let successCount = 0;
      let errorCount = 0;
      let started = false;

      const onProgress = (current: number, total: number, filePath: string, success: boolean, error?: Error) => {
        if (!started) {
          this.presenter.stopLoading();
          this.presenter.startProgress(total);
          started = true;
        }
        
        this.presenter.updateProgress(current, filePath);
        
        if (success) {
          this.presenter.showFileUploaded(filePath);
          successCount++;
        } else {
          this.presenter.showFileError(filePath, new Error(describeError(error)));
          errorCount++;
        }
      };

      const iterator = walde.site({ id: siteId })
        .uploadUiFromFolder({
          ...builtUi,
          onProgress,
          onLeftOut: (paths) => {
            this.presenter.stopLoading();
            this.presenter.showWarning(renderLeftOut(paths, workspaceRoot !== undefined ? 'the workspace' : 'the pushed folder'));
          },
        });

      const result = await iterator.resolve();
      
      if (result.isErr()) {
        if (started) {
          this.presenter.stopProgress();
        } else {
          this.presenter.stopLoading();
        }
        const error = result.unwrapErr();
        if (error instanceof WaldeUploadError) {
          this.presenter.showUploadSummary(successCount, errorCount);
          this.presenter.showError(error.siteState);
          return;
        }
        this.presenter.showError(describeError(error));
        return;
      }
      
      this.presenter.stopProgress();
      this.presenter.showUploadSummary(successCount, errorCount);

      if (!options.noCacheInvalidation) {
        const invalidationResult = await walde.site({ id: siteId })
          .invalidateCache()
          .resolve();

        if (invalidationResult.isErr()) {
          this.presenter.showWarning(`Cache invalidation failed: ${invalidationResult.unwrapErr().message}`);
        } else {
          // Invalidation succeeded; no action needed
        }
      } else {
        // Cache invalidation skipped per --no-cache-invalidation flag
      }
      
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      } else {
        throw new Error('An unexpected error occurred');
      }
    }
  }
}
