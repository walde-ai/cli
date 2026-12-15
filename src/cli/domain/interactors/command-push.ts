import { execSync } from 'child_process';
import { existsSync } from 'fs';
import {
  MakeWaldeAdmin,
  MakeWaldeWorkspace,
  CredentialsProvider,
  ProjectWorkspaceConfig,
  renderAuthSummary,
  type CloudApiAuthSummary,
} from '@walde.ai/sdk';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudDependencyInstaller } from '@/cli/domain/ports/out/cloud-dependency-installer';
import { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';
import { CheckCloudCode } from '@/cli/domain/interactors/check-cloud-code';
import { checkEnvLocalGitTracked } from '@/cli/domain/interactors/local-env-file-checks';
import { commandFailureError } from '@/cli/domain/utils/command-failure';
import { resolve } from 'path';

export interface CommandPushOptions {
  targetOption?: string;
  siteIdOption?: string;
  noCacheInvalidation?: boolean;
}

/**
 * Command interactor for the unified push command.
 * Orchestrates: install cloud deps (if a cloud package exists) → build UI →
 * push UI → invalidate cache → push the cloud code (if the APIs or the stores
 * directory exists).
 *
 * There is no content and no asset folder step: the project repository
 * carries no content folder, and content and assets are managed through the
 * platform's write surface (the hub, the CLI publish commands, or the SDK).
 */
export class CommandPush {
  private readonly checkCloudCode: CheckCloudCode;

  constructor(
    private readonly resolveTarget: ResolveTarget,
    private readonly presenter: IPushPresenter,
    private readonly credentialsProvider: CredentialsProvider,
    private readonly configLoader: ILoadConfig,
    private readonly cloudDependencyInstaller: ICloudDependencyInstaller,
    cloudTypeChecker: ICloudTypeChecker,
  ) {
    this.checkCloudCode = new CheckCloudCode(cloudTypeChecker);
  }

  async execute(workspaceConfig: ProjectWorkspaceConfig, rootPath: string, options: CommandPushOptions): Promise<void> {
    const { siteId } = await this.resolveTarget.execute({
      siteIdOption: options.siteIdOption,
      targetOption: options.targetOption,
      workspaceConfig
    });

    const config = await this.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      endpoint: config.settings.endpoint,
      clientId: config.settings.clientId,
      region: config.settings.region,
      s3ClientFactory: config.s3ClientFactory
    });

    // The cloud package dependencies must be installed before the UI build
    // runs. A UI type-checked by `vue-tsc` imports its cloud API contracts
    // (`import type { ... } from '../cloud/src/contracts/...'`), and those
    // contract files import their schema library (zod), which resolves from
    // the cloud package's own node_modules. On a fresh clone (e.g. the
    // Fargate deploy task) that directory does not exist until this install
    // runs, so building first fails with `error TS2307: Cannot find module
    // 'zod'` and nothing is deployed (gamma deploy failure 2026-08-29).
    const cloudPackagePath = resolve(rootPath, 'dev/cloud');
    const hasCloudPackage = existsSync(resolve(cloudPackagePath, 'package.json'));
    if (hasCloudPackage) {
      await this.runStep('Installing cloud dependencies...', async () => {
        await this.cloudDependencyInstaller.install({ cloudDirectory: cloudPackagePath });
      });
      await this.runStep('Syncing user pool registries...', async () => {
        const synced = await MakeWaldeWorkspace().userPools({ path: rootPath }).sync().resolve();
        if (synced.isErr()) {
          throw synced.unwrapErr();
        }
      });
      await this.runStep('Type-checking cloud code...', async () => {
        await this.checkCloudCode.execute({
          workspaceRoot: rootPath,
          cloudDirectory: cloudPackagePath,
        });
      });
    }

    if (workspaceConfig.ui.buildCommand !== null) {
      const buildCommand = workspaceConfig.ui.buildCommand;
      const buildCwd = resolve(rootPath, workspaceConfig.ui.workingDirectory);
      await this.runStep('Building UI...', async () => {
        try {
          execSync(buildCommand, {
            cwd: buildCwd,
            stdio: 'pipe'
          });
        } catch (error) {
          throw commandFailureError(error, buildCommand);
        }
      });
    }

    const uiPath = resolve(rootPath, workspaceConfig.ui.workingDirectory, workspaceConfig.ui.distFolder);
    await this.runStep('Pushing UI...', async () => {
      const result = await walde.site({ id: siteId })
        .uploadUiFromFolder({ path: uiPath })
        .resolve();
      if (result.isErr()) {
        throw result.unwrapErr();
      }
    });

    if (!options.noCacheInvalidation) {
      await this.runStep('Invalidating cache...', async () => {
        const result = await walde.site({ id: siteId })
          .invalidateCache()
          .resolve();
        if (result.isErr()) {
          throw result.unwrapErr();
        }
      });
    }

    // The cloud code is the last step: the tasks of dev/cloud/src/tasks and
    // dev/cloud/src/apis alongside the stores of dev/cloud/src/stores travel
    // in one push, and a project needs any of the three directories to have it.
    // The stores directory is always passed, existing or not; a missing
    // directory means no stores.
    const cloudTasksPath = resolve(rootPath, 'dev/cloud/src/tasks');
    const cloudApisPath = resolve(rootPath, 'dev/cloud/src/apis');
    const cloudStoresPath = resolve(rootPath, 'dev/cloud/src/stores');
    const cloudUserPoolsPath = resolve(rootPath, 'dev/cloud/src/user-pools');
    if (
      existsSync(cloudTasksPath) ||
      existsSync(cloudApisPath) ||
      existsSync(cloudStoresPath) ||
      existsSync(cloudUserPoolsPath)
    ) {
      const trackedWarning = checkEnvLocalGitTracked(rootPath);
      if (trackedWarning !== null) {
        this.presenter.presentStepWarning(trackedWarning);
      }
      // The cloud package dependencies were already installed at the top of
      // this execute (they must exist before the UI build); the push only
      // reads the declarations, bundles the tasks and uploads them.
      let warnings: string[] = [];
      let unconfiguredRequired: string[] = [];
      let authSummary: CloudApiAuthSummary | undefined;
      await this.runStep('Pushing cloud code...', async () => {
        const result = await walde.site({ id: siteId })
          .cloud()
          .tasks()
          .directories({ tasks: [cloudTasksPath, cloudApisPath], stores: cloudStoresPath, userPools: cloudUserPoolsPath })
          .push()
          .resolve();
        if (result.isErr()) {
          throw result.unwrapErr();
        }
        const deployed = result.unwrap();
        warnings = deployed.warnings ?? [];
        unconfiguredRequired = deployed.unconfiguredRequired ?? [];
        authSummary = deployed.authSummary;
      });
      if (authSummary !== undefined) {
        const renderedSummary = renderAuthSummary(authSummary);
        if (renderedSummary.length > 0) {
          this.presenter.presentStepInfo(renderedSummary);
        }
      }
      for (const warning of warnings) {
        this.presenter.presentStepWarning(warning);
      }
      for (const name of unconfiguredRequired) {
        this.presenter.presentStepWarning(
          `Required configuration without a value: ${name}. Its task answers an error until you set it: walde env set ${name}`,
        );
      }
    }
  }

  private async runStep(label: string, action: () => Promise<void> | void): Promise<void> {
    this.presenter.startStep(label);
    const startTime = Date.now();
    try {
      await action();
      const elapsedMs = Date.now() - startTime;
      this.presenter.completeStep(elapsedMs);
    } catch (error) {
      this.presenter.failStep(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }
}
