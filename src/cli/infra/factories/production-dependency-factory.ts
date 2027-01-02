import type { FeedCommandGroupDependencies } from '@/cli/infra/commands/feed/index';
import type { FilesCommandGroupDependencies } from '@/cli/infra/commands/files/index';
import type { CaseCommandGroupDependencies } from '@/cli/infra/commands/case/index';
import type { PresetCommandGroupDependencies } from '@/cli/infra/commands/preset/index';
import { createPresetSiteResolver } from '@/cli/domain/interactors/preset-redirect';
import { DependencyFactory } from './dependency-factory';
import { SiteCommandGroupDependencies } from '@/cli/infra/commands/site/index';
import { ContentCommandGroupDependencies } from '@/cli/infra/commands/content/index';
import { UiCommandGroupDependencies } from '@/cli/infra/commands/ui/index';
import { AssetCommandGroupDependencies } from '@/cli/infra/commands/asset/index';
import { LoginCommandGroupDependencies } from '@/cli/infra/commands/login/index';
import { CredentialsCommandGroupDependencies } from '@/cli/infra/commands/credentials/index';
import { InitCommandGroupDependencies } from '@/cli/infra/commands/init/index';
import { FrontendCommandGroupDependencies } from '@/cli/infra/commands/frontend/index';
import { CurlCommandGroupDependencies } from '@/cli/infra/commands/curl/index';
import { CacheCommandGroupDependencies } from '@/cli/infra/commands/cache/index';
import { WsCommandGroupDependencies } from '@/cli/infra/commands/ws/index';
import { PushCommandGroupDependencies } from '@/cli/infra/commands/push/index';
import { ProjectCommandGroupDependencies } from '@/cli/infra/commands/project/index';
import { BriefCommandGroupDependencies } from '@/cli/infra/commands/brief/index';
import { KbCommandGroupDependencies } from '@/cli/infra/commands/kb/index';
import { FormatCommandGroupDependencies } from '@/cli/infra/commands/format/index';
import { ApiCommandGroupDependencies } from '@/cli/infra/commands/api/index';
import { AgentCommandGroupDependencies } from '@/cli/infra/commands/agent/index';
import { SkillCommandGroupDependencies } from '@/cli/infra/commands/skill/index';
import { ToolCommandGroupDependencies } from '@/cli/infra/commands/tool/index';
import { TaskCommandGroupDependencies } from '@/cli/infra/commands/task/index';
import { EventCommandGroupDependencies } from '@/cli/infra/commands/event/index';
import { StoreCommandGroupDependencies } from '@/cli/infra/commands/store/index';
import { WorkflowCommandGroupDependencies } from '@/cli/infra/commands/workflow/index';
import type { ChartCommandDependencies } from '@/cli/infra/commands/chart/index';
import type { LedgerCommandDependencies } from '@/cli/infra/commands/ledger/index';
import { UserPoolCommandGroupDependencies } from '@/cli/infra/commands/user-pool/index';
import { UserCommandGroupDependencies } from '@/cli/infra/commands/user/index';
import { EnvCommandGroupDependencies } from '@/cli/infra/commands/env/index';
import { DevCommandGroupDependencies } from '@/cli/infra/commands/dev/index';
import { CloudCommandGroupDependencies } from '@/cli/infra/commands/cloud/index';
import { DeployCommandGroupDependencies } from '@/cli/infra/commands/deploy/index';
import { BillingCommandGroupDependencies } from '@/cli/infra/commands/billing/index';
import { GitHubCommandGroupDependencies } from '@/cli/infra/commands/github/index';
import { MemberCommandGroupDependencies } from '@/cli/infra/commands/member/index';
import { StripeCommandGroupDependencies } from '@/cli/infra/commands/stripe/index';
import { WhatsAppCommandGroupDependencies } from '@/cli/infra/commands/whatsapp/index';
import type { LinkedAccountCommandGroupDependencies } from '@/cli/infra/commands/linked-account/index';
import { SystemWaitClock } from '@/cli/infra/adapters/system-wait-clock';
import { ICredentialsRepoFactory } from '@/cli/domain/ports/in/i-credentials-repo-factory';
import { ConfigLoaderFactory } from '@/cli/infra/factories/index';
import { PresenterFactory } from '@/cli/infra/presenters/presenter-factory';
import { JWTCredentialParser } from '@/cli/infra/adapters/out/jwt-credential-parser';
import { ApiProjectRepository } from '@/cli/infra/adapters/api-project-repository';
import { NodeProcessSpawner, SdkWorkspaceRootResolver, CloudDependencyInstaller, NpmPackageInstaller, TscCloudTypeChecker } from '@/cli/infra/adapters/out';
/**
 * Production dependency factory that creates dependencies using production services
 */
export class ProductionDependencyFactory implements DependencyFactory {
  constructor(private readonly credentialsRepoFactory: ICredentialsRepoFactory) {}

  private createCredentialsRepo() {
    return this.credentialsRepoFactory.create();
  }

  private createProjectRepository(): ApiProjectRepository {
    return new ApiProjectRepository(
      this.createCredentialsRepo(),
      ConfigLoaderFactory.Create()
    );
  }

  createSiteCommandGroupDependencies(): SiteCommandGroupDependencies {
    return {
      list: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createSitePresenter(),
      },
      create: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createSitePresenter(),
      },
      associateCertificates: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createSitePresenter(),
      },
      addCustomDomain: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createSitePresenter(),
      },
      delete: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createSitePresenter(),
      },
    };
  }

  createContentCommandGroupDependencies(): ContentCommandGroupDependencies {
    return {
      list: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createContentPresenter(),
      },
      push: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createContentPresenter(),
        projectRepository: this.createProjectRepository(),
      },
      publish: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createContentPresenter(),
        projectRepository: this.createProjectRepository(),
      },
      pushCustom: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createContentPresenter(),
        projectRepository: this.createProjectRepository(),
      },
      delete: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createContentPresenter(),
        projectRepository: this.createProjectRepository(),
      },
      restore: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createContentPresenter(),
        projectRepository: this.createProjectRepository(),
      },
    };
  }

  createUiCommandGroupDependencies(): UiCommandGroupDependencies {
    return {
      push: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createUiPresenter(),
        projectRepository: this.createProjectRepository(),
      },
    };
  }

  createAssetCommandGroupDependencies(): AssetCommandGroupDependencies {
    return {
      list: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createAssetPresenter(),
        projectRepository: this.createProjectRepository(),
      },
      delete: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createAssetPresenter(),
        projectRepository: this.createProjectRepository(),
      },
      rename: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createAssetPresenter(),
        projectRepository: this.createProjectRepository(),
      },
      push: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createAssetPresenter(),
        projectRepository: this.createProjectRepository(),
      },
    };
  }

  createLoginCommandGroupDependencies(): LoginCommandGroupDependencies {
    return {
      login: {
        configLoaderFactory: ConfigLoaderFactory,
        presenter: PresenterFactory.createAuthPresenter(),
        credentialsRepoFactory: this.credentialsRepoFactory,
      },
    };
  }

  createCredentialsCommandGroupDependencies(): CredentialsCommandGroupDependencies {
    return {
      get: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        credentialParser: new JWTCredentialParser(),
        presenter: PresenterFactory.createCredentialsPresenter(),
      },
      refresh: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createCredentialsPresenter(),
      },
      getToken: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createCredentialsPresenter(),
      },
    };
  }

  createInitCommandGroupDependencies(): InitCommandGroupDependencies {
    return {
      init: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        packageInstaller: new NpmPackageInstaller(),
      },
    };
  }

  createFrontendCommandGroupDependencies(): FrontendCommandGroupDependencies {
    return {
      content: {
        presenter: PresenterFactory.createFrontendContentPresenter(),
      },
      manifest: {
        list: {
          presenter: PresenterFactory.createFrontendManifestPresenter(),
        },
      },
    };
  }

  createCurlCommandGroupDependencies(): CurlCommandGroupDependencies {
    return {
      curl: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
      },
    };
  }

  createCacheCommandGroupDependencies(): CacheCommandGroupDependencies {
    return {
      invalidate: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createCachePresenter(),
        projectRepository: this.createProjectRepository(),
      },
    };
  }

  createWsCommandGroupDependencies(): WsCommandGroupDependencies {
    return {
      connect: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
      },
    };
  }

  createPushCommandGroupDependencies(): PushCommandGroupDependencies {
    return {
      push: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        projectRepository: this.createProjectRepository(),
        cloudDependencyInstaller: new CloudDependencyInstaller(),
        cloudTypeChecker: new TscCloudTypeChecker(new NodeProcessSpawner()),
      },
    };
  }

  createProjectCommandGroupDependencies(): ProjectCommandGroupDependencies {
    return {
      list: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createProjectPresenter(),
      },
      create: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createProjectPresenter(),
      },
      delete: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createProjectPresenter(),
      },
    };
  }

  createBriefCommandGroupDependencies(): BriefCommandGroupDependencies {
    const deps = {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createBriefPresenter(),
    };

    return {
      create: deps,
      list: deps,
      show: deps,
      events: deps,
      setSections: deps,
      implement: deps,
      markImplemented: deps,
      fail: deps,
      archive: deps,
      comment: {
        add: deps,
      },
      event: {
        append: deps,
      },
    };
  }

  createKbCommandGroupDependencies(): KbCommandGroupDependencies {
    const deps = {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createKnowledgeBasePresenter(),
    };

    return {
      search: deps,
      fetch: deps,
    };
  }

  createFormatCommandGroupDependencies(): FormatCommandGroupDependencies {
    const deps = {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createFormatPresenter(),
    };

    return {
      list: deps,
      create: deps,
      edit: deps,
      delete: deps,
    };
  }

  createApiCommandGroupDependencies(): ApiCommandGroupDependencies {
    return {
      create: {},
    };
  }

  createTaskCommandGroupDependencies(): TaskCommandGroupDependencies {
    return {
      create: {},
      run: {},
    };
  }

  createAgentCommandGroupDependencies(): AgentCommandGroupDependencies {
    return {
      create: {},
      profile: { create: {} },
      check: {},
    };
  }

  createSkillCommandGroupDependencies(): SkillCommandGroupDependencies {
    return {
      create: {},
    };
  }

  createToolCommandGroupDependencies(): ToolCommandGroupDependencies {
    return {
      create: {},
      run: {},
    };
  }

  createEventCommandGroupDependencies(): EventCommandGroupDependencies {
    return {
      emit: {},
    };
  }

  createFeedCommandGroupDependencies(): FeedCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createFeedPresenter(),
      projectRepository: this.createProjectRepository(),
    };
  }

  createFilesCommandGroupDependencies(): FilesCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createFilesPresenter(),
      projectRepository: this.createProjectRepository(),
    };
  }

  createWorkflowCommandGroupDependencies(): WorkflowCommandGroupDependencies {
    return {
      start: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createWorkflowPresenter(),
        projectRepository: this.createProjectRepository(),
        clock: new SystemWaitClock(),
      },
      local: { presenter: PresenterFactory.createWorkflowPresenter(), clock: new SystemWaitClock() },
    };
  }

  createCaseCommandGroupDependencies(): CaseCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createCasePresenter(),
      projectRepository: this.createProjectRepository(),
      clock: new SystemWaitClock(),
    };
  }

  createStoreCommandGroupDependencies(): StoreCommandGroupDependencies {
    const browseDeps = {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createStorePresenter(),
      projectRepository: this.createProjectRepository(),
    };
    return {
      create: {},
      list: browseDeps,
      scan: browseDeps,
      get: browseDeps,
      put: browseDeps,
      delete: browseDeps,
    };
  }

  createChartCommandDependencies(): ChartCommandDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createChartPresenter(),
      projectRepository: this.createProjectRepository(),
    };
  }

  createLedgerCommandDependencies(): LedgerCommandDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createLedgerPresenter(),
      projectRepository: this.createProjectRepository(),
    };
  }

  createUserPoolCommandGroupDependencies(): UserPoolCommandGroupDependencies {
    return {
      create: {},
      list: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        projectRepository: this.createProjectRepository(),
      },
    };
  }

  createPresetCommandGroupDependencies(): PresetCommandGroupDependencies {
    const resolveSite = createPresetSiteResolver({
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      projectRepository: this.createProjectRepository(),
    });
    return { add: { resolveSite }, info: { resolveSite } };
  }

  createUserCommandGroupDependencies(): UserCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      projectRepository: this.createProjectRepository(),
      presenter: PresenterFactory.createUserPresenter(),
    };
  }

  createEnvCommandGroupDependencies(): EnvCommandGroupDependencies {
    const envDeps = {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      presenter: PresenterFactory.createEnvPresenter(),
      projectRepository: this.createProjectRepository(),
    };
    return {
      list: envDeps,
      set: envDeps,
      delete: envDeps,
      propagate: envDeps,
      rotateKey: envDeps,
    };
  }

  createDevCommandGroupDependencies(): DevCommandGroupDependencies {
    const spawner = new NodeProcessSpawner();
    return {
      start: {
        workspaceRootResolver: new SdkWorkspaceRootResolver(),
        processSpawner: spawner,
        cloudTypeChecker: new TscCloudTypeChecker(spawner),
      },
    };
  }

  createDeployCommandGroupDependencies(): DeployCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
    };
  }

  createBillingCommandGroupDependencies(): BillingCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
    };
  }

  createLinkedAccountCommandGroupDependencies(): LinkedAccountCommandGroupDependencies {
    return { credentialsProvider: this.createCredentialsRepo(), configLoader: ConfigLoaderFactory.Create() };
  }

  createWhatsAppCommandGroupDependencies(): WhatsAppCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
    };
  }

  createStripeCommandGroupDependencies(): StripeCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
    };
  }

  createGitHubCommandGroupDependencies(): GitHubCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      clock: new SystemWaitClock(),
    };
  }

  createMemberCommandGroupDependencies(): MemberCommandGroupDependencies {
    return {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
    };
  }

  createCloudCommandGroupDependencies(): CloudCommandGroupDependencies {
    const pushDeps = {
      credentialsProvider: this.createCredentialsRepo(),
      configLoader: ConfigLoaderFactory.Create(),
      projectRepository: this.createProjectRepository(),
      cloudDependencyInstaller: new CloudDependencyInstaller(),
      cloudTypeChecker: new TscCloudTypeChecker(new NodeProcessSpawner()),
    };
    return {
      push: pushDeps,
      api: {
        push: pushDeps,
      },
      deploy: {
        credentialsProvider: pushDeps.credentialsProvider,
        configLoader: pushDeps.configLoader,
        projectRepository: pushDeps.projectRepository,
      },
      error: {
        credentialsProvider: this.createCredentialsRepo(),
        configLoader: ConfigLoaderFactory.Create(),
        presenter: PresenterFactory.createCloudErrorPresenter(),
        projectRepository: this.createProjectRepository(),
      },
      version: {
        credentialsProvider: pushDeps.credentialsProvider,
        configLoader: pushDeps.configLoader,
        presenter: PresenterFactory.createCloudVersionPresenter(),
        projectRepository: pushDeps.projectRepository,
      },
    };
  }
}
