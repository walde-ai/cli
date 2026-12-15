import { existsSync } from 'fs';
import { dirname, resolve } from 'path';
import { stat } from 'fs/promises';

import { CredentialsProvider, FileWorkspaceConfigRepo, ProjectWorkspaceConfig } from '@walde.ai/sdk';
import { ResolveTarget } from './resolve-target';
import { CommandCloudPush } from './command-cloud-push';
import { IPushPresenter } from '@/cli/domain/ports/presenters/i-push-presenter';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ICloudDependencyInstaller } from '@/cli/domain/ports/out/cloud-dependency-installer';
import { ICloudTypeChecker } from '@/cli/domain/ports/out/cloud-type-checker';
import { UserError } from '@/cli/domain/exceptions';

export interface CommandCloudApiPushOptions {
  path?: string;
  siteId?: string;
  target?: string;
}

/**
 * Legacy command interactor for `walde cloud api push`.
 *
 * Delegates to `CommandCloudPush`. When `--path` is passed, treats it as a
 * single task/API directory and resolves its sibling `stores` directory. When
 * `--path` is omitted, scans both `dev/cloud/src/tasks` and `dev/cloud/src/apis`
 * (verifying at least one exists) alongside `dev/cloud/src/stores`.
 */
export class CommandCloudApiPush {
  private readonly cloudPush: CommandCloudPush;

  constructor(
    resolveTarget: ResolveTarget,
    presenter: IPushPresenter,
    credentialsProvider: CredentialsProvider,
    configLoader: ILoadConfig,
    cloudDependencyInstaller: ICloudDependencyInstaller,
    cloudTypeChecker: ICloudTypeChecker,
  ) {
    this.cloudPush = new CommandCloudPush(
      resolveTarget,
      presenter,
      credentialsProvider,
      configLoader,
      cloudDependencyInstaller,
      cloudTypeChecker,
    );
  }

  async execute(options: CommandCloudApiPushOptions): Promise<void> {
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
    options: CommandCloudApiPushOptions,
  ): Promise<void> {
    if (options.path !== undefined) {
      const explicitDir = resolve(rootPath, options.path);
      const stats = await stat(explicitDir);
      if (!stats.isDirectory()) {
        throw new UserError(`Cloud API path ${explicitDir} is not a directory`);
      }
      await this.cloudPush.executeDirectories({
        workspaceConfig,
        rootPath,
        taskDirectories: [explicitDir],
        storesDirectory: resolve(dirname(explicitDir), 'stores'),
        userPoolsDirectory: resolve(dirname(explicitDir), 'user-pools'),
        cloudDependencyDirectory: explicitDir,
        stepLabel: 'Pushing cloud APIs...',
        siteId: options.siteId,
        target: options.target,
      });
      return;
    }

    const cloudTasksPath = resolve(rootPath, 'dev/cloud/src/tasks');
    const cloudApisPath = resolve(rootPath, 'dev/cloud/src/apis');
    const cloudStoresPath = resolve(rootPath, 'dev/cloud/src/stores');
    const cloudUserPoolsPath = resolve(rootPath, 'dev/cloud/src/user-pools');

    if (!existsSync(cloudTasksPath) && !existsSync(cloudApisPath)) {
      throw new UserError(
        `Neither ${cloudTasksPath} nor ${cloudApisPath} exists. Create a task first with "walde task create".`,
      );
    }

    const cloudDependencyDirectory = existsSync(cloudTasksPath) ? cloudTasksPath : cloudApisPath;

    await this.cloudPush.executeDirectories({
      workspaceConfig,
      rootPath,
      taskDirectories: [cloudTasksPath, cloudApisPath],
      storesDirectory: cloudStoresPath,
      userPoolsDirectory: cloudUserPoolsPath,
      cloudDependencyDirectory,
      stepLabel: 'Pushing cloud APIs...',
      siteId: options.siteId,
      target: options.target,
    });
  }
}
