import type { IWorkflowPresenter } from '@/cli/domain/ports/presenters/i-workflow-presenter';
import { WorkflowPresenterV1 } from './workflow-presenter-v1';
import type { IFilesPresenter } from '@/cli/domain/ports/presenters/i-files-presenter';
import { FilesPresenterV1 } from './files-presenter-v1';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';
import { CasePresenterV1 } from './case-presenter-v1';
import type { IFeedPresenter } from '@/cli/domain/ports/presenters/i-feed-presenter';
import { FeedPresenterV1 } from './feed-presenter-v1';
import { IAuthPresenter } from '@/cli/domain/ports/presenters/i-auth-presenter';
import { ISitePresenter } from '@/cli/domain/ports/presenters/i-site-presenter';
import { IContentPresenter } from '@/cli/domain/ports/presenters/i-content-presenter';
import { IUiPresenter } from '@/cli/domain/ports/presenters/i-ui-presenter';
import { IAssetPresenter } from '@/cli/domain/ports/presenters/i-asset-presenter';
import { ICachePresenter } from '@/cli/domain/ports/presenters/i-cache-presenter';
import { IWorkspacePresenter } from '@/cli/domain/ports/presenters/i-workspace-presenter';
import { IProjectPresenter } from '@/cli/domain/ports/presenters/i-project-presenter';
import { IBriefPresenter } from '@/cli/domain/ports/presenters/i-brief-presenter';
import { IKnowledgeBasePresenter } from '@/cli/domain/ports/presenters/i-knowledge-base-presenter';
import { IFormatPresenter } from '@/cli/domain/ports/presenters/i-format-presenter';
import { IStorePresenter } from '@/cli/domain/ports/presenters/i-store-presenter';
import { IEnvPresenter } from '@/cli/domain/ports/presenters/i-env-presenter';
import { ICloudDeployPresenter } from '@/cli/domain/ports/presenters/i-cloud-deploy-presenter';
import { IDeployPresenter } from '@/cli/domain/ports/presenters/i-deploy-presenter';
import type { IUserAccountsPresenter } from '@/cli/domain/ports/presenters/i-user-accounts-presenter';
import { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';
import { ICredentialsPresenterV1 } from '@/cli/domain/ports/presenters/i-credentials-presenter-v1';
import { IFrontendManifestPresenter } from '@/cli/domain/ports/presenters/i-frontend-manifest-presenter';
import { IFrontendContentPresenter } from '@/cli/domain/ports/presenters/i-frontend-content-presenter';
import { AuthPresenterV1 } from './auth-presenter-v1';
import { SitePresenterV1 } from './site-presenter-v1';
import { ContentPresenterV1 } from './content-presenter-v1';
import { UiPresenterV1 } from './ui-presenter-v1';
import { AssetPresenterV1 } from './asset-presenter-v1';
import { CachePresenterV1 } from './cache-presenter-v1';
import { WorkspacePresenterV1 } from './workspace-presenter-v1';
import { ProjectPresenterV1 } from './project-presenter-v1';
import { BriefPresenterV1 } from './brief-presenter-v1';
import { KnowledgeBasePresenterV1 } from './knowledge-base-presenter-v1';
import { FormatPresenterV1 } from './format-presenter-v1';
import { StorePresenterV1 } from './store-presenter-v1';
import { ChartPresenterV1 } from './chart-presenter-v1';
import { LedgerPresenterV1 } from './ledger-presenter-v1';
import type { ILedgerPresenter } from '@/cli/domain/ports/presenters/i-ledger-presenter';
import type { IChartPresenter } from '@/cli/domain/ports/presenters/i-chart-presenter';
import { CloudErrorPresenterV1 } from './cloud-error-presenter-v1';
import { ICloudErrorPresenter } from '@/cli/domain/ports/presenters/i-cloud-error-presenter';
import { EnvPresenterV1 } from './env-presenter-v1';
import { CloudDeployPresenterV1 } from './cloud-deploy-presenter-v1';
import type { ICloudVersionPresenter } from '@/cli/domain/ports/presenters/i-cloud-version-presenter';
import { CloudVersionPresenterV1 } from './cloud-version-presenter-v1';
import { DeployPresenterV1 } from './deploy-presenter-v1';
import { BillingPresenterV1 } from './billing-presenter-v1';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';
import { UserAccountsPresenterV1 } from './user-accounts-presenter-v1';
import { UserPresenterV1 } from './user-presenter-v1';
import { CredentialsPresenterV1 } from './credentials-presenter-v1';
import { FrontendManifestPresenterV1 } from './frontend-manifest-presenter-v1';
import { FrontendContentPresenterV1 } from './frontend-content-presenter-v1';
import { DefaultSpinnerComponent } from './components/default-spinner-component';
import { DefaultPromptComponent } from './components/default-prompt-component';
import { ProcessTerminalComponent } from './components/process-terminal-component';
import { DefaultProgressComponent } from './components/default-progress-component';
import { DefaultPresenterConfig } from './default-presenter-config';
import { GitHubPresenterV1 } from './github-presenter-v1';
import { MemberPresenterV1 } from './member-presenter-v1';
import type { IGitHubPresenter } from '@/cli/domain/ports/presenters/i-github-presenter';
import type { IMemberPresenter } from '@/cli/domain/ports/presenters/i-member-presenter';
import { StripePresenterV1 } from './stripe-presenter-v1';
import type { IStripePresenter } from '@/cli/domain/ports/presenters/i-stripe-presenter';
import { WhatsAppPresenterV1 } from './whatsapp-presenter-v1';
import type { IWhatsAppPresenter } from '@/cli/domain/ports/presenters/i-whatsapp-presenter';
import { LinkedAccountPresenterV1 } from './linked-account-presenter-v1';
import type { ILinkedAccountPresenter } from '@/cli/domain/ports/presenters/i-linked-account-presenter';

/**
 * Factory for creating presenters
 */
export class PresenterFactory {
  /**
   * Create authentication presenter
   */
  public static createAuthPresenter(): IAuthPresenter {
    const spinner = new DefaultSpinnerComponent();
    const prompt = new DefaultPromptComponent();
    const config = DefaultPresenterConfig;
    
    return new AuthPresenterV1(spinner, prompt, config);
  }

  /**
   * Create site presenter
   */
  public static createSitePresenter(): ISitePresenter {
    const spinner = new DefaultSpinnerComponent();
    const prompt = new DefaultPromptComponent();
    const config = DefaultPresenterConfig;
    
    return new SitePresenterV1(spinner, prompt, config);
  }

  /**
   * Create content presenter
   */
  public static createContentPresenter(): IContentPresenter {
    const spinner = new DefaultSpinnerComponent();
    const progress = new DefaultProgressComponent();
    const config = DefaultPresenterConfig;
    
    return new ContentPresenterV1(spinner, progress, config);
  }

  /**
   * Create UI presenter
   */
  public static createUiPresenter(): IUiPresenter {
    const spinner = new DefaultSpinnerComponent();
    const progress = new DefaultProgressComponent();
    const config = DefaultPresenterConfig;
    
    return new UiPresenterV1(spinner, progress, config);
  }

  /**
   * Create asset presenter
   */
  public static createAssetPresenter(): IAssetPresenter {
    const spinner = new DefaultSpinnerComponent();
    const progress = new DefaultProgressComponent();
    const prompt = new DefaultPromptComponent();
    const config = DefaultPresenterConfig;

    return new AssetPresenterV1(spinner, progress, prompt, config);
  }

  /**
   * Create cache presenter
   */
  public static createCachePresenter(): ICachePresenter {
    const spinner = new DefaultSpinnerComponent();
    const config = DefaultPresenterConfig;

    return new CachePresenterV1(spinner, config);
  }

  /**
   * Create workspace presenter
   */
  public static createWorkspacePresenter(): IWorkspacePresenter {
    const prompt = new DefaultPromptComponent();
    const config = DefaultPresenterConfig;

    return new WorkspacePresenterV1(prompt, config);
  }

  /**
   * Create project presenter
   */
  public static createProjectPresenter(): IProjectPresenter {
    const spinner = new DefaultSpinnerComponent();
    const prompt = new DefaultPromptComponent();
    const config = DefaultPresenterConfig;

    return new ProjectPresenterV1(spinner, prompt, config);
  }

  /**
   * Create brief presenter
   */
  public static createBriefPresenter(): IBriefPresenter {
    const spinner = new DefaultSpinnerComponent();
    const prompt = new DefaultPromptComponent();
    const config = DefaultPresenterConfig;

    return new BriefPresenterV1(spinner, prompt, config);
  }

  /**
   * Create knowledge base presenter
   */
  public static createKnowledgeBasePresenter(): IKnowledgeBasePresenter {
    const spinner = new DefaultSpinnerComponent();
    const config = DefaultPresenterConfig;

    return new KnowledgeBasePresenterV1(spinner, config);
  }

  /**
   * Create format presenter
   */
  public static createFormatPresenter(): IFormatPresenter {
    const spinner = new DefaultSpinnerComponent();
    const prompt = new DefaultPromptComponent();
    const config = DefaultPresenterConfig;

    return new FormatPresenterV1(spinner, prompt, config);
  }

  public static createCasePresenter(): ICasePresenter {
    return new CasePresenterV1({ terminal: new ProcessTerminalComponent(), prompt: new DefaultPromptComponent() });
  }

  public static createCloudVersionPresenter(): ICloudVersionPresenter {
    return new CloudVersionPresenterV1({ terminal: new ProcessTerminalComponent(), prompt: new DefaultPromptComponent() });
  }

  /**
   * Create workflow presenter
   */
  public static createWorkflowPresenter(): IWorkflowPresenter {
    return new WorkflowPresenterV1();
  }

  /**
   * Create store presenter
   */
  public static createFilesPresenter(): IFilesPresenter {
    return new FilesPresenterV1(new DefaultPromptComponent());
  }

  public static createStorePresenter(): IStorePresenter {
    const prompt = new DefaultPromptComponent();
    return new StorePresenterV1(prompt);
  }

  /**
   * Create the presenter of `walde feed`
   */
  public static createFeedPresenter(): IFeedPresenter {
    return new FeedPresenterV1();
  }

  /**
   * Create the presenter of `walde chart` and `walde account`
   */
  public static createChartPresenter(): IChartPresenter {
    return new ChartPresenterV1();
  }

  /**
   * Create the presenter of `walde ledger`
   */
  public static createLedgerPresenter(): ILedgerPresenter {
    return new LedgerPresenterV1();
  }

  /**
   * Create the presenter of `walde cloud error`
   */
  public static createCloudErrorPresenter(): ICloudErrorPresenter {
    return new CloudErrorPresenterV1();
  }

  /**
   * Create environment presenter
   */
  public static createEnvPresenter(): IEnvPresenter {
    const prompt = new DefaultPromptComponent();
    return new EnvPresenterV1(prompt);
  }

  /**
   * Create the presenter of `walde cloud deploy list` and `status`
   */
  public static createCloudDeployPresenter(): ICloudDeployPresenter {
    return new CloudDeployPresenterV1();
  }

  /**
   * Create the presenter of `walde deploy list`, `restore` and `status`
   */
  public static createDeployPresenter(): IDeployPresenter {
    return new DeployPresenterV1(new DefaultPromptComponent());
  }

  /**
   * Create the presenter of `walde billing`
   */
  public static createBillingPresenter(): IBillingPresenter {
    return new BillingPresenterV1();
  }

  /**
   * Create the presenter of `walde github`
   */
  public static createGitHubPresenter(): IGitHubPresenter {
    return new GitHubPresenterV1(
      new DefaultPromptComponent(),
      () => process.stdin.isTTY === true,
      (text) => { process.stdout.write(text); },
      (text) => { process.stderr.write(text); },
    );
  }

  /**
   * Create the presenter of `walde member`
   */
  public static createMemberPresenter(): IMemberPresenter {
    return new MemberPresenterV1({
      prompt: new DefaultPromptComponent(),
      write: (text) => { process.stdout.write(text); },
      writeError: (text) => { process.stderr.write(text); },
    });
  }

  /**
   * Create the presenter of `walde whatsapp`
   */
  public static createWhatsAppPresenter(): IWhatsAppPresenter {
    return new WhatsAppPresenterV1({
      prompt: new DefaultPromptComponent(),
      stdinIsTerminal: () => process.stdin.isTTY === true,
      write: (text) => { process.stdout.write(text); },
      writeError: (text) => { process.stderr.write(text); },
    });
  }

  /**
   * Create the presenter of `walde stripe`
   */
  public static createStripePresenter(): IStripePresenter {
    return new StripePresenterV1({
      prompt: new DefaultPromptComponent(),
      write: (text) => { process.stdout.write(text); },
      writeError: (text) => { process.stderr.write(text); },
    });
  }

  /**
   * Create the presenter of `walde linked-account`
   */
  public static createLinkedAccountPresenter(): ILinkedAccountPresenter {
    return new LinkedAccountPresenterV1({
      write: (text) => { process.stdout.write(text); },
      writeError: (text) => { process.stderr.write(text); },
    });
  }

  /**
   * Create the presenter of `walde user link`, `accounts` and `unlink`
   */
  public static createUserAccountsPresenter(): IUserAccountsPresenter {
    return new UserAccountsPresenterV1({
      write: (text) => { process.stdout.write(text); },
      writeError: (text) => { process.stderr.write(text); },
    });
  }

  /**
   * Create user administration presenter
   */
  public static createUserPresenter(): IUserPresenter {
    const prompt = new DefaultPromptComponent();
    return new UserPresenterV1(prompt);
  }

  /**
   * Create credentials presenter
   */
  public static createCredentialsPresenter(): ICredentialsPresenterV1 {
    const spinner = new DefaultSpinnerComponent();
    
    return new CredentialsPresenterV1(spinner);
  }

  /**
   * Create frontend manifest presenter
   */
  public static createFrontendManifestPresenter(): IFrontendManifestPresenter {
    const spinner = new DefaultSpinnerComponent();
    const config = DefaultPresenterConfig;
    
    return new FrontendManifestPresenterV1(spinner, config);
  }

  /**
   * Create frontend content presenter
   */
  public static createFrontendContentPresenter(): IFrontendContentPresenter {
    const spinner = new DefaultSpinnerComponent();
    const config = DefaultPresenterConfig;
    
    return new FrontendContentPresenterV1(spinner, config);
  }
}
