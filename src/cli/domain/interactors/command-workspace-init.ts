import { existsSync } from 'fs';
import * as path from 'path';
import { MakeWaldeAdmin, CredentialsProvider, ProjectWorkspaceConfig, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { IWorkspacePresenter } from '@/cli/domain/ports/presenters/i-workspace-presenter';
import { UserError } from '@/cli/domain/exceptions';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IPackageInstaller } from '@/cli/domain/ports/out/package-installer';

/**
 * The UI build command `walde init` writes. It installs the UI package before
 * building because `walde push` runs it as-is, including on a fresh clone such
 * as the deploy container's, where `dev/ui/node_modules` does not exist and a
 * bare `npm run build` fails with `vue-tsc: command not found`. The scaffold
 * carries no lockfile, so it is `npm install` rather than `npm ci`.
 */
export const DEFAULT_UI_BUILD_COMMAND = 'npm install && npm run build';
const DEFAULT_UI_WORKING_DIRECTORY = './dev/ui';
const DEFAULT_UI_DIST_FOLDER = 'dist';

export interface WorkspaceInitOptions {
  targetPath?: string;
  /** When provided, scaffolds locally without any backend interaction. */
  projectId?: string;
  /** Skips installing the npm dependencies of `dev/cloud` and `dev/ui` after scaffolding. */
  skipInstall?: boolean;
  /**
   * `--confirm`: skips the "Initialize workspace?" confirmation. Without a
   * project ID it also takes the default UI settings instead of prompting.
   */
  confirm?: boolean;
}

/**
 * The message `walde init` exits with when an install failed: the scaffold
 * stays, and the user finishes by hand, as create-vite and create-next-app do.
 */
export function installFailedMessage(failedPackagePaths: readonly string[]): string {
  return [
    'The workspace was created, but installing its dependencies failed. To finish, run:',
    ...failedPackagePaths.map((packagePath): string => `  cd ${packagePath} && npm install`),
    'from the workspace root. To initialise without network access, pass --skip-install and install later.',
  ].join('\n');
}

interface ProjectStatus {
  state: string;
}

/**
 * Command interactor for `walde init`.
 *
 * When a projectId is given directly, scaffolds the workspace locally without
 * any backend interaction — the project ID is taken as valid. This is the
 * recommended flow for local development and demos.
 *
 * When no projectId is provided, reads the existing `walde.json`, waits until
 * the backend project transitions to ACTIVE (for projects provisioned via the
 * Hub), then asks for UI/content configuration.
 *
 * Both paths end by installing the npm dependencies of the scaffolded cloud
 * and UI packages (unless `skipInstall`), so `walde dev` and `walde push` work
 * right away. A failed install does not undo the scaffold: the command fails
 * (exit 1) with the commands that finish the install by hand.
 *
 * Prompts need a terminal: the presenter's confirmation names `--confirm` as
 * its skip flag, so without a terminal and without `--confirm` the shared
 * prompt component refuses with a `UserError` before anything is written.
 */
export class CommandWorkspaceInit {
  /** Maximum time to wait for project to reach ACTIVE state. */
  private static readonly POLL_TIMEOUT_MS = 5 * 60 * 1000;
  private static readonly POLL_INTERVAL_MS = 5_000;

  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: IWorkspacePresenter,
    private readonly configLoader: ILoadConfig,
    private readonly packageInstaller: IPackageInstaller
  ) {}

  async execute(options: WorkspaceInitOptions): Promise<void> {
    const workspacePath = path.resolve(options.targetPath || process.cwd());
    const repo = new FileWorkspaceConfigRepo();

    const confirm = options.confirm === true;

    const initialized = options.projectId
      ? await this.initWithProjectId(workspacePath, options.projectId, repo, confirm)
      : await this.initFromRemote(workspacePath, repo, confirm);

    if (initialized === null) {
      return;
    }

    await this.installDependencies(workspacePath, initialized, options.skipInstall === true);
  }

  /**
   * Installs `dev/cloud` and the UI working directory, each only when the
   * scaffold left a `package.json` there.
   */
  private async installDependencies(
    workspacePath: string,
    workspaceConfig: ProjectWorkspaceConfig,
    skipInstall: boolean
  ): Promise<void> {
    const packageDirectories = [
      path.join(workspacePath, 'dev/cloud'),
      path.resolve(workspacePath, workspaceConfig.ui.workingDirectory),
    ].filter((directory, index, all) =>
      all.indexOf(directory) === index && existsSync(path.join(directory, 'package.json'))
    );
    const relative = (directory: string): string => path.relative(workspacePath, directory) || '.';

    if (skipInstall) {
      this.presenter.presentInstallSkipped(packageDirectories.map(relative));
      return;
    }

    const failed: string[] = [];
    for (const directory of packageDirectories) {
      this.presenter.presentInstallStart(relative(directory));
      try {
        await this.packageInstaller.install({ packageDirectory: directory });
        this.presenter.presentInstallSuccess(relative(directory));
      } catch (error) {
        failed.push(relative(directory));
        this.presenter.presentInstallFailure(
          relative(directory),
          error instanceof Error ? error.message : String(error)
        );
      }
    }

    if (failed.length > 0) {
      throw new UserError(installFailedMessage(failed));
    }
  }

  /**
   * Fast local path: project ID supplied directly, no backend interaction.
   * Uses the default UI layout and scaffolds immediately. The configuration
   * concerns the UI only: there is no content block to configure. Returns the
   * written configuration, or `null` when the user cancels.
   */
  private async initWithProjectId(
    workspacePath: string,
    projectId: string,
    repo: FileWorkspaceConfigRepo,
    confirm: boolean
  ): Promise<ProjectWorkspaceConfig | null> {
    const ui = {
      buildCommand: DEFAULT_UI_BUILD_COMMAND,
      workingDirectory: DEFAULT_UI_WORKING_DIRECTORY,
      distFolder: DEFAULT_UI_DIST_FOLDER,
    };
    const workspaceConfig = new ProjectWorkspaceConfig(projectId, ui);

    this.presenter.presentInitSummary(workspaceConfig);

    const shouldProceed = confirm || await this.presenter.confirmInit(workspacePath);
    if (!shouldProceed) {
      console.log('Workspace initialization cancelled.');
      return null;
    }

    await repo.save(workspacePath, workspaceConfig);

    const config = await this.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      endpoint: config.settings.endpoint,
      clientId: config.settings.clientId,
      region: config.settings.region,
      s3ClientFactory: config.s3ClientFactory
    });

    const result = await walde.workspace().init({
      targetPath: workspacePath,
      projectId,
      ui
    }).resolve();

    if (result.isErr()) {
      throw new Error(result.unwrapErr());
    }

    console.log('✓ Workspace initialized successfully!');
    return workspaceConfig;
  }

  /**
   * Remote path: no project ID given, reads walde.json, polls backend until
   * ACTIVE, then prompts for the UI configuration only. Returns the written
   * configuration, or `null` when the user cancels.
   */
  private async initFromRemote(
    workspacePath: string,
    repo: FileWorkspaceConfigRepo,
    confirm: boolean
  ): Promise<ProjectWorkspaceConfig | null> {
    const minimal = await repo.loadMinimal(workspacePath);
    const projectId = minimal.projectId;

    const config = await this.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      endpoint: config.settings.endpoint,
      clientId: config.settings.clientId,
      region: config.settings.region,
      s3ClientFactory: config.s3ClientFactory
    });

    await this.waitForActive(walde, projectId);

    // `--confirm` makes the command non-interactive: it takes the defaults.
    const buildCommand = confirm
      ? DEFAULT_UI_BUILD_COMMAND
      : await this.presenter.requestBuildCommand(DEFAULT_UI_BUILD_COMMAND);
    const workingDirectory = confirm
      ? DEFAULT_UI_WORKING_DIRECTORY
      : await this.presenter.requestWorkingDirectory(DEFAULT_UI_WORKING_DIRECTORY);
    const distFolder = confirm
      ? DEFAULT_UI_DIST_FOLDER
      : await this.presenter.requestDistFolder(DEFAULT_UI_DIST_FOLDER);

    const workspaceConfig = new ProjectWorkspaceConfig(
      projectId,
      { buildCommand, workingDirectory, distFolder }
    );

    this.presenter.presentInitSummary(workspaceConfig);

    const shouldProceed = confirm || await this.presenter.confirmInit(workspacePath);
    if (!shouldProceed) {
      console.log('Workspace initialization cancelled.');
      return null;
    }

    const result = await walde.workspace().init({
      targetPath: workspacePath,
      projectId,
      ui: { buildCommand, workingDirectory, distFolder }
    }).resolve();

    if (result.isErr()) {
      throw new Error(result.unwrapErr());
    }

    console.log('✓ Workspace initialized successfully!');
    return workspaceConfig;
  }

  /**
   * Poll the backend until the project reaches ACTIVE state (or fails).
   */
  private async waitForActive(walde: any, projectId: string): Promise<void> {
    const startTime = Date.now();
    let lastState = '';

    while (Date.now() - startTime < CommandWorkspaceInit.POLL_TIMEOUT_MS) {
      const result = await walde.api().call({
        method: 'GET',
        endpoint: `/v1/projects/${projectId}`
      }).resolve();

      if (result.isErr()) {
        throw new Error(`Failed to load project: ${result.unwrapErr()}`);
      }

      const project = result.unwrap() as ProjectStatus;

      if (project.state === 'ACTIVE') {
        return;
      }
      if (project.state === 'ERROR') {
        throw new Error(`Project ${projectId} entered ERROR state during provisioning`);
      }

      if (project.state !== lastState) {
        console.log(`Waiting for project ${projectId} to become ACTIVE (current: ${project.state})...`);
        lastState = project.state;
      }

      await this.sleep(CommandWorkspaceInit.POLL_INTERVAL_MS);
    }

    throw new Error(`Timed out waiting for project ${projectId} to become ACTIVE`);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
