import { execSync } from 'child_process';
import { existsSync } from 'fs';
import {
  MakeWaldeAdmin,
  MakeWaldeWorkspace,
  CredentialsProvider,
  ProjectWorkspaceConfig,
  renderAuthSummary,
  renderCloudDeployChanges,
  WaldeCloudDeployError,
  WaldeNewerContentKeptError,
  type CloudApiAuthSummary,
  type CloudApiCustomPath,
  type CloudContainerPoolGroup,
  type CloudDeployTriggerSummaryRow,
  type CloudDeployWorkflowTriggerSummaryRow,
  type CloudSharedLambda,
  type Result,
  type UnconfiguredRequiredEntry,
} from '@walde.ai/sdk';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudDependencyInstaller } from '@/cli/domain/ports/out/cloud-dependency-installer';
import { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';
import type { IPushOutcomeWriter, PushStepId } from '@/cli/domain/ports/out/push-outcome-writer';
import { CheckCloudCode } from '@/cli/domain/interactors/check-cloud-code';
import { checkEnvLocalGitTracked } from '@/cli/domain/interactors/local-env-file-checks';
import { commandFailureError } from '@/cli/domain/utils/command-failure';
import { describeError } from '@/cli/domain/utils/describe-error';
import { renderCustomPaths } from '@/cli/domain/interactors/render-custom-paths';
import { renderContainerPools } from '@/cli/domain/interactors/render-container-pools';
import { renderContainerWarning } from '@/cli/domain/interactors/render-container-warning';
import { renderLeftOut } from '@/cli/domain/interactors/render-left-out';
import { renderSharedLambdas } from '@/cli/domain/interactors/render-shared-lambdas';
import { renderSourceFolder } from '@/cli/domain/interactors/render-source-folder';
import { renderPublishedWorkflows, renderTaskVersions } from '@/cli/domain/interactors/render-task-versions';
import { renderTriggerSummary, renderWorkflowTriggerSummary } from '@/cli/domain/interactors/render-trigger-summary';
import { renderUndeclaredReads } from '@/cli/domain/interactors/render-undeclared-reads';
import { renderNewRequired, renderUnconfiguredRequired } from '@/cli/domain/interactors/render-unconfigured-required';
import { UserError } from '@/cli/domain/exceptions';
import { relative, resolve } from 'path';

/** The directories of the code an agent is made of, which the cloud push reads beside the stores. */
const AGENT_DIRECTORIES: readonly string[] = ['dev/cloud/src/tools', 'dev/cloud/src/skills', 'dev/cloud/src/connectors', 'dev/cloud/src/agents', 'dev/cloud/src/steps'];

/**
 * The message `walde push` prints when the UI output folder is missing after
 * the build step: either no build command is configured, or the configured
 * one wrote its output elsewhere.
 */
export function missingUiOutputMessage(uiOutputPath: string, buildCommand: string | null): string {
  if (buildCommand === null) {
    return `The UI build output ${uiOutputPath} does not exist and walde.json sets no "ui.buildCommand". ` +
      'Set "ui.buildCommand" in walde.json (a workspace from `walde init` uses "npm install && npm run build") ' +
      'or build the UI before pushing.';
  }
  return `The UI build command "${buildCommand}" did not produce ${uiOutputPath}. ` +
    'Check "ui.workingDirectory" and "ui.distFolder" in walde.json.';
}

/** The longest message the outcome file carries. */
export const PUSH_OUTCOME_MESSAGE_MAX_LENGTH = 1_000;

/** What one push has done so far, for its outcome file. */
interface PushProgress {
  runningStep: PushStepId | null;
  uiPublished: boolean;
  cloudDeployId: string | null;
}

export interface CommandPushOptions {
  targetOption?: string;
  siteIdOption?: string;
  noCacheInvalidation?: boolean;
  /**
   * Set when this push is a project's first deploy, which publishes only
   * what nobody pushed yet. It names the ETags of the platform's placeholder
   * page, the only page that it replaces, and says whether it brings the
   * platform's own starter, whose cloud code a later first deploy may replace.
   */
  firstDeploy?: { readonly placeholderEtags: readonly string[]; readonly isStarter: boolean };
}

/**
 * Command interactor for the unified push command.
 * Orchestrates: install cloud deps (if a cloud package exists) → build UI →
 * push the cloud code (if a tasks, APIs, stores or user pools directory
 * exists) and wait for its deploy's outcome → push UI → invalidate cache.
 *
 * The cloud code goes before the UI so a deploy the platform refuses or fails
 * stops the push before the UI is uploaded: the site never serves a new UI
 * over cloud code that was not applied. A UI upload that fails after the
 * cloud code deployed leaves the new cloud code under the previous UI, and
 * the push fails loudly.
 *
 * There is no content and no asset folder step: the project repository
 * carries no content folder, and content and assets are managed through the
 * platform's write surface (the hub, the CLI publish commands, or the SDK).
 *
 * A project's first deploy (`firstDeploy`) replaces nothing that was pushed
 * to the site in the meantime. Cloud code that is already there ends the push
 * before the UI, which was built for other cloud code; a page that is no
 * longer the placeholder is kept. Either way the push completes, with
 * `uiPublished` false.
 *
 * With an outcome writer (the deploy container sets `WALDE_PUSH_OUTCOME_FILE`)
 * the command records how it ended: the id of the step that failed, or
 * `push` for an error outside any step, the error's first 1,000 characters,
 * whether Pushing UI completed, and the cloud code deploy id. The terminal
 * output does not change.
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
    private readonly outcomeWriter: IPushOutcomeWriter | null = null,
  ) {
    this.checkCloudCode = new CheckCloudCode(cloudTypeChecker);
  }

  async execute(workspaceConfig: ProjectWorkspaceConfig, rootPath: string, options: CommandPushOptions): Promise<void> {
    const progress: PushProgress = { runningStep: null, uiPublished: false, cloudDeployId: null };
    try {
      await this.push(workspaceConfig, rootPath, options, progress);
    } catch (error) {
      if (error instanceof WaldeCloudDeployError && error.deployId !== '') {
        progress.cloudDeployId = error.deployId;
      }
      const message = error instanceof Error ? error.message : String(error);
      await this.outcomeWriter?.write({
        state: 'failed',
        step: progress.runningStep ?? 'push',
        message: message.slice(0, PUSH_OUTCOME_MESSAGE_MAX_LENGTH),
        uiPublished: progress.uiPublished,
        cloudDeployId: progress.cloudDeployId,
      });
      throw error;
    }
    await this.outcomeWriter?.write({
      state: 'completed',
      step: null,
      message: null,
      uiPublished: progress.uiPublished,
      cloudDeployId: progress.cloudDeployId,
    });
  }

  private async push(
    workspaceConfig: ProjectWorkspaceConfig,
    rootPath: string,
    options: CommandPushOptions,
    progress: PushProgress,
  ): Promise<void> {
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
      await this.runStep(progress, 'cloud-install', 'Installing cloud dependencies...', async () => {
        await this.cloudDependencyInstaller.install({ cloudDirectory: cloudPackagePath });
      });
      await this.runStep(progress, 'user-pools', 'Syncing user pool registries...', async () => {
        const synced = await MakeWaldeWorkspace().userPools({ path: rootPath }).sync().resolve();
        if (synced.isErr()) {
          throw synced.unwrapErr();
        }
        // The registries `walde.files('<name>')`, `walde.feed('<name>')` and
        // `this.context.case` are typed from sync in this step: a step of their own would need a
        // new PushStepId, which the platform's deployment failure reasons do
        // not know yet.
        const syncedFiles = await MakeWaldeWorkspace().fileStores({ path: rootPath }).sync().resolve();
        if (syncedFiles.isErr()) {
          throw syncedFiles.unwrapErr();
        }
        const syncedCategories = await MakeWaldeWorkspace().caseCategories({ path: rootPath }).sync().resolve();
        if (syncedCategories.isErr()) {
          throw syncedCategories.unwrapErr();
        }
        const syncedFeeds = await MakeWaldeWorkspace().feeds({ path: rootPath }).sync().resolve();
        if (syncedFeeds.isErr()) {
          throw syncedFeeds.unwrapErr();
        }
      });
      await this.runStep(progress, 'cloud-typecheck', 'Type-checking cloud code...', async () => {
        await this.checkCloudCode.execute({
          workspaceRoot: rootPath,
          cloudDirectory: cloudPackagePath,
        });
      });
    }

    if (workspaceConfig.ui.buildCommand !== null) {
      const buildCommand = workspaceConfig.ui.buildCommand;
      const buildCwd = resolve(rootPath, workspaceConfig.ui.workingDirectory);
      await this.runStep(progress, 'ui-build', 'Building UI...', async () => {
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

    // The cloud code goes before the UI: the tasks of dev/cloud/src/tasks and
    // dev/cloud/src/apis alongside the stores and user pools travel in one
    // push, and a project needs any of the directories below to have it. The
    // stores and user pools directories are always passed, existing or not;
    // a missing directory means none. The SDK push waits for the deploy's
    // outcome and errs when the platform refuses or fails it, which stops
    // this command before the UI is uploaded.
    // The UI output must exist before anything is uploaded: the cloud code
    // deploys first, so a missing dist folder found at the UI step would
    // leave the site with new cloud code and the old UI. Without this check
    // the upload also fails on a bare `ENOENT ... scandir`, which says
    // nothing about the build command that should have made it.
    const uiPath = resolve(rootPath, workspaceConfig.ui.workingDirectory, workspaceConfig.ui.distFolder);
    if (!existsSync(uiPath)) {
      throw new UserError(missingUiOutputMessage(relative(rootPath, uiPath), workspaceConfig.ui.buildCommand));
    }
    const uiCheck = await MakeWaldeWorkspace().checkBuiltUi({ path: uiPath, workspaceRoot: rootPath }).resolve();
    if (uiCheck.isErr()) {
      throw new UserError(`${describeError(uiCheck.unwrapErr())} The push stopped at ${relative(rootPath, uiPath)}: check the UI build and "ui.distFolder" in walde.json.`);
    }
    const sourceWarning = renderSourceFolder(relative(rootPath, uiPath) || '.', uiCheck.unwrap().sourceMarkers);
    if (sourceWarning.length > 0) {
      this.presenter.presentStepWarning(sourceWarning);
    }

    const cloudTasksPath = resolve(rootPath, 'dev/cloud/src/tasks');
    const cloudApisPath = resolve(rootPath, 'dev/cloud/src/apis');
    const cloudStoresPath = resolve(rootPath, 'dev/cloud/src/stores');
    const cloudUserPoolsPath = resolve(rootPath, 'dev/cloud/src/user-pools');
    // The push reads the presets directory beside the user pools one, and the
    // workflows, cases, and templates directories beside the stores one.
    const cloudPresetsPath = resolve(rootPath, 'dev/cloud/src/presets');
    const cloudWorkflowsPath = resolve(rootPath, 'dev/cloud/src/workflows');
    const cloudCasesPath = resolve(rootPath, 'dev/cloud/src/cases');
    const cloudTemplatesPath = resolve(rootPath, 'dev/cloud/src/templates');
    if (
      existsSync(cloudTasksPath) ||
      existsSync(cloudApisPath) ||
      existsSync(cloudStoresPath) ||
      existsSync(cloudUserPoolsPath) ||
      existsSync(cloudPresetsPath) ||
      existsSync(cloudWorkflowsPath) ||
      existsSync(cloudCasesPath) ||
      existsSync(cloudTemplatesPath) ||
      AGENT_DIRECTORIES.some((directory) => existsSync(resolve(rootPath, directory)))
    ) {
      const trackedWarning = checkEnvLocalGitTracked(rootPath);
      if (trackedWarning !== null) {
        this.presenter.presentStepWarning(trackedWarning);
      }
      // The cloud package dependencies were already installed at the top of
      // this execute (they must exist before the UI build); the push only
      // reads the declarations, bundles the tasks, uploads them and waits.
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
      const kept: { cloudCode: WaldeNewerContentKeptError | null } = { cloudCode: null };
      await this.runStep(progress, 'cloud-push', 'Pushing cloud code...', async () => {
        const result = await walde.site({ id: siteId })
          .cloud()
          .tasks()
          .directories({ tasks: [cloudTasksPath, cloudApisPath], stores: cloudStoresPath, userPools: cloudUserPoolsPath })
          .push({
            onNewRequiredEntries: (entries) => this.presenter.presentStepWarning(renderNewRequired(entries)),
            onUndeclaredReads: (reads) => this.presenter.presentStepWarning(renderUndeclaredReads(reads)),
            ...(options.firstDeploy !== undefined ? { firstDeploy: { isStarter: options.firstDeploy.isStarter } } : {}),
          })
          .resolve();
        if (result.isErr()) {
          const error = result.unwrapErr();
          if (error instanceof WaldeNewerContentKeptError) {
            kept.cloudCode = error;
            return;
          }
          throw error;
        }
        const deployed = result.unwrap();
        progress.cloudDeployId = deployed.deployId;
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
      if (kept.cloudCode !== null) {
        this.presenter.presentStepWarning(`${kept.cloudCode.message} This first deploy published nothing.`);
        return;
      }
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

    const uiKept = await this.pushUi(progress, async () => await walde.site({ id: siteId })
      .uploadUiFromFolder({
        path: uiPath,
        workspaceRoot: rootPath,
        onLeftOut: (paths) => this.presenter.presentStepWarning(renderLeftOut(paths, 'the workspace')),
        ...(options.firstDeploy !== undefined ? { firstDeploy: { placeholderEtags: options.firstDeploy.placeholderEtags } } : {}),
      })
      .resolve());
    progress.uiPublished = uiKept === null;
    if (uiKept !== null) {
      this.presenter.presentStepWarning(uiKept.message);
    }

    if (!options.noCacheInvalidation) {
      await this.runStep(progress, 'cache-invalidate', 'Invalidating cache...', async () => {
        const result = await walde.site({ id: siteId })
          .invalidateCache()
          .resolve();
        if (result.isErr()) {
          throw result.unwrapErr();
        }
      });
    }
  }

  /** Runs the UI step; answers why the site's page was kept, or `null` when the UI was published. */
  private async pushUi(
    progress: PushProgress,
    upload: () => Promise<Result<void, Error>>,
  ): Promise<WaldeNewerContentKeptError | null> {
    let kept: WaldeNewerContentKeptError | null = null;
    await this.runStep(progress, 'ui-push', 'Pushing UI...', async () => {
      const result = await upload();
      if (result.isErr()) {
        const error = result.unwrapErr();
        if (!(error instanceof WaldeNewerContentKeptError)) {
          throw error;
        }
        kept = error;
      }
    });
    return kept;
  }

  private async runStep(
    progress: PushProgress,
    stepId: PushStepId,
    label: string,
    action: () => Promise<void> | void,
  ): Promise<void> {
    progress.runningStep = stepId;
    this.presenter.startStep(label);
    const startTime = Date.now();
    try {
      await action();
      const elapsedMs = Date.now() - startTime;
      this.presenter.completeStep(elapsedMs);
      progress.runningStep = null;
    } catch (error) {
      this.presenter.failStep(error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
  }
}
