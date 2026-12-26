import { existsSync } from 'fs';
import { dirname, resolve } from 'path';
import { stat } from 'fs/promises';

import {
  CredentialsProvider,
  FileWorkspaceConfigRepo,
  MakeWaldeAdmin,
  MakeWaldeWorkspace,
  ProjectWorkspaceConfig,
  renderAuthSummary,
  renderCloudDeployChanges,
  type CloudApiAuthSummary,
  type CloudApiCustomPath,
  type CloudContainerPoolGroup,
  type CloudDeployTriggerSummaryRow,
  type CloudDeployWorkflowTriggerSummaryRow,
  type CloudSharedLambda,
  type UnconfiguredRequiredEntry,
} from '@walde.ai/sdk';
import { ResolveTarget } from './resolve-target';
import { renderCustomPaths } from './render-custom-paths';
import { renderContainerPools } from './render-container-pools';
import { renderContainerWarning } from './render-container-warning';
import { renderSharedLambdas } from './render-shared-lambdas';
import { renderPublishedWorkflows, renderTaskVersions } from './render-task-versions';
import { renderTriggerSummary, renderWorkflowTriggerSummary } from './render-trigger-summary';
import { renderUndeclaredReads } from './render-undeclared-reads';
import { renderNewRequired, renderUnconfiguredRequired } from './render-unconfigured-required';
import { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudDependencyInstaller } from '@/cli/domain/ports/out/cloud-dependency-installer';
import { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';
import { CheckCloudCode } from '@/cli/domain/interactors/check-cloud-code';
import { checkEnvLocalGitTracked } from '@/cli/domain/interactors/local-env-file-checks';
import { UserError } from '@/cli/domain/exceptions';

export interface CommandCloudPushOptions {
  /** Cloud source root directory (default: `dev/cloud/src`). */
  path?: string;
  siteId?: string;
  target?: string;
}

export interface CommandCloudPushDirectoriesInput {
  workspaceConfig: ProjectWorkspaceConfig;
  rootPath: string;
  taskDirectories: readonly string[];
  storesDirectory: string;
  /** The user pools directory; a missing directory means no user pools. */
  userPoolsDirectory: string;
  cloudDependencyDirectory: string;
  stepLabel: string;
  siteId?: string;
  target?: string;
}

/**
 * The nearest directory holding a `package.json`, walking up from
 * `startDir` and stopping at `stopDir`: the cloud package the type check
 * runs in. `null` when there is none.
 */
function findCloudPackageDirectory(startDir: string, stopDir: string): string | null {
  let current = resolve(startDir);
  const boundary = resolve(stopDir);
  while (true) {
    if (existsSync(resolve(current, 'package.json'))) {
      return current;
    }
    if (current === boundary) {
      return null;
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

/**
 * Command interactor for `walde cloud push`: installs cloud dependencies,
 * syncs the user pool registries and type-checks the cloud package, pushes
 * every task under `tasks/` and `apis/` alongside `stores/` and
 * `user-pools/`, prints the auth summary, and reports schema-export and
 * unconfigured-environment warnings.
 */
export class CommandCloudPush {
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

  async execute(options: CommandCloudPushOptions): Promise<void> {
    const workspaceConfigRepo = new FileWorkspaceConfigRepo();
    const workspaceResult = await workspaceConfigRepo.findWorkspaceWithRoot();

    if (!workspaceResult) {
      throw new UserError('No workspace detected. Run "walde init" to initialize a workspace.');
    }

    await this.executeResolved(workspaceResult.config, workspaceResult.rootPath, options);
  }

  async executeResolved(
    workspaceConfig: ProjectWorkspaceConfig,
    rootPath: string,
    options: CommandCloudPushOptions,
  ): Promise<void> {
    const cloudSrcPath = resolve(rootPath, options.path ?? 'dev/cloud/src');
    const stats = await stat(cloudSrcPath);
    if (!stats.isDirectory()) {
      throw new UserError(`Cloud source path ${cloudSrcPath} is not a directory`);
    }

    await this.executeDirectories({
      workspaceConfig,
      rootPath,
      taskDirectories: [resolve(cloudSrcPath, 'tasks'), resolve(cloudSrcPath, 'apis')],
      storesDirectory: resolve(cloudSrcPath, 'stores'),
      userPoolsDirectory: resolve(cloudSrcPath, 'user-pools'),
      cloudDependencyDirectory: cloudSrcPath,
      stepLabel: 'Pushing cloud code...',
      siteId: options.siteId,
      target: options.target,
    });
  }

  async executeDirectories(input: CommandCloudPushDirectoriesInput): Promise<void> {
    const { siteId } = await this.resolveTarget.execute({
      siteIdOption: input.siteId,
      targetOption: input.target,
      workspaceConfig: input.workspaceConfig,
    });

    const config = await this.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      endpoint: config.settings.endpoint,
      clientId: config.settings.clientId,
      region: config.settings.region,
      s3ClientFactory: config.s3ClientFactory,
    });

    await this.runStep('Installing cloud dependencies...', async () => {
      await this.cloudDependencyInstaller.install({ cloudDirectory: input.cloudDependencyDirectory });
    });

    const cloudPackagePath = findCloudPackageDirectory(input.cloudDependencyDirectory, input.rootPath);
    if (cloudPackagePath !== null) {
      await this.runStep('Syncing user pool registries...', async () => {
        const synced = await MakeWaldeWorkspace().userPools({ path: input.rootPath }).sync().resolve();
        if (synced.isErr()) {
          throw synced.unwrapErr();
        }
      });
      await this.runStep('Syncing file store registries...', async () => {
        const synced = await MakeWaldeWorkspace().fileStores({ path: input.rootPath }).sync().resolve();
        if (synced.isErr()) {
          throw synced.unwrapErr();
        }
        const syncedCategories = await MakeWaldeWorkspace().caseCategories({ path: input.rootPath }).sync().resolve();
        if (syncedCategories.isErr()) {
          throw syncedCategories.unwrapErr();
        }
      });
      await this.runStep('Syncing feed registries...', async () => {
        const synced = await MakeWaldeWorkspace().feeds({ path: input.rootPath }).sync().resolve();
        if (synced.isErr()) {
          throw synced.unwrapErr();
        }
      });
      await this.runStep('Type-checking cloud code...', async () => {
        await this.checkCloudCode.execute({
          workspaceRoot: input.rootPath,
          cloudDirectory: cloudPackagePath,
        });
      });
    }

    const trackedWarning = checkEnvLocalGitTracked(input.rootPath);
    if (trackedWarning !== null) {
      this.presenter.presentStepWarning(trackedWarning);
    }

    let warnings: string[] = [];
    let unconfiguredRequired: readonly UnconfiguredRequiredEntry[] = [];
    let authSummary: CloudApiAuthSummary | undefined;
    let completedLine: string | undefined;
    let versionLines: readonly string[] = [];
    let containerWarnings: readonly string[] = [];
    let triggerSummary: readonly CloudDeployTriggerSummaryRow[] = [];
    let workflowTriggerSummary: readonly CloudDeployWorkflowTriggerSummaryRow[] = [];
    let sharedLambdas: readonly CloudSharedLambda[] = [];
    let containerPools: readonly CloudContainerPoolGroup[] = [];
    let customPaths: readonly CloudApiCustomPath[] = [];
    await this.runStep(input.stepLabel, async () => {
      const result = await walde
        .site({ id: siteId })
        .cloud()
        .tasks()
        .directories({
          tasks: [...input.taskDirectories],
          stores: input.storesDirectory,
          userPools: input.userPoolsDirectory,
        })
        .push({
          onNewRequiredEntries: (entries) => this.presenter.presentStepWarning(renderNewRequired(entries)),
          onUndeclaredReads: (reads) => this.presenter.presentStepWarning(renderUndeclaredReads(reads)),
        })
        .resolve();

      if (result.isErr()) {
        throw result.unwrapErr();
      }
      const deployed = result.unwrap();
      warnings = deployed.warnings ?? [];
      unconfiguredRequired = deployed.unconfiguredRequiredEntries ?? [];
      authSummary = deployed.authSummary;
      if (deployed.deployState === 'completed') {
        completedLine = `Cloud code deploy ${deployed.deployId} completed: ${renderCloudDeployChanges(deployed.changes)}`;
        versionLines = [...renderPublishedWorkflows(deployed.publishedWorkflows), ...renderTaskVersions(deployed)];
      }
      containerWarnings = deployed.containerWarnings ?? [];
      triggerSummary = deployed.triggerSummary ?? [];
      workflowTriggerSummary = deployed.workflowTriggerSummary ?? [];
      sharedLambdas = deployed.sharedLambdas ?? [];
      containerPools = deployed.containerPools ?? [];
      customPaths = deployed.customPaths ?? [];
    });
    if (completedLine !== undefined) {
      this.presenter.presentStepInfo(completedLine);
    }
    for (const line of versionLines) {
      this.presenter.presentStepInfo(line);
    }
    for (const warning of containerWarnings) {
      this.presenter.presentStepWarning(renderContainerWarning(warning));
    }

    if (authSummary !== undefined) {
      const renderedSummary = renderAuthSummary(authSummary);
      if (renderedSummary.length > 0) {
        this.presenter.presentStepInfo(renderedSummary);
      }
    }
    for (const rendered of [renderTriggerSummary(triggerSummary), renderWorkflowTriggerSummary(workflowTriggerSummary)]) {
      if (rendered.length > 0) {
        this.presenter.presentStepInfo(rendered);
      }
    }
    const renderedCustomPaths = renderCustomPaths(customPaths);
    if (renderedCustomPaths.length > 0) {
      this.presenter.presentStepInfo(renderedCustomPaths);
    }
    const renderedSharedLambdas = renderSharedLambdas(sharedLambdas);
    if (renderedSharedLambdas.length > 0) {
      this.presenter.presentStepInfo(renderedSharedLambdas);
    }
    const renderedContainerPools = renderContainerPools(containerPools);
    if (renderedContainerPools.length > 0) {
      this.presenter.presentStepInfo(renderedContainerPools);
    }

    for (const warning of warnings) {
      this.presenter.presentStepWarning(warning);
    }
    const renderedUnconfigured = renderUnconfiguredRequired(unconfiguredRequired);
    if (renderedUnconfigured.length > 0) {
      this.presenter.presentStepWarning(renderedUnconfigured);
    }
  }

  private async runStep(label: string, action: () => Promise<void> | void): Promise<void> {
    this.presenter.startStep(label);
    const startTime = Date.now();
    try {
      await action();
      this.presenter.completeStep(Date.now() - startTime);
    } catch (error) {
      this.presenter.failStep(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }
}
