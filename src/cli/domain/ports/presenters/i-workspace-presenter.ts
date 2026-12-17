import { ProjectWorkspaceConfig } from '@walde.ai/sdk';

/**
 * Interface for `walde init` user interactions.
 *
 * The init command now starts from an existing walde.json (created by
 * `walde create project`), so site selection and project creation prompts
 * are no longer part of this presenter.
 */
export interface IWorkspacePresenter {
  confirmInit(path: string): Promise<boolean>;
  requestBuildCommand(defaultValue: string): Promise<string>;
  requestWorkingDirectory(defaultValue: string): Promise<string>;
  requestDistFolder(defaultValue: string): Promise<string>;
  presentInitSummary(config: ProjectWorkspaceConfig): void;
  /** An npm install of one workspace package (path relative to the workspace) starts. */
  presentInstallStart(packagePath: string): void;
  presentInstallSuccess(packagePath: string): void;
  /** One install failed with its cause; the interactor then fails with the commands that finish it. */
  presentInstallFailure(packagePath: string, message: string): void;
  /** `--skip-install` was given: names the packages the user must install before `walde dev`. */
  presentInstallSkipped(packagePaths: readonly string[]): void;
}
