import type { PresetCommandGroupDependencies } from '@/cli/infra/commands/preset/index';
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
import { TaskCommandGroupDependencies } from '@/cli/infra/commands/task/index';
import { EventCommandGroupDependencies } from '@/cli/infra/commands/event/index';
import { StoreCommandGroupDependencies } from '@/cli/infra/commands/store/index';
import type { FilesCommandGroupDependencies } from '@/cli/infra/commands/files/index';
import type { ChartCommandDependencies } from '@/cli/infra/commands/chart/index';
import type { LedgerCommandDependencies } from '@/cli/infra/commands/ledger/index';
import { UserPoolCommandGroupDependencies } from '@/cli/infra/commands/user-pool/index';
import { UserCommandGroupDependencies } from '@/cli/infra/commands/user/index';
import { EnvCommandGroupDependencies } from '@/cli/infra/commands/env/index';
import { DevCommandGroupDependencies } from '@/cli/infra/commands/dev/index';
import { CloudCommandGroupDependencies } from '@/cli/infra/commands/cloud/index';
import { DeployCommandGroupDependencies } from '@/cli/infra/commands/deploy/index';
import { BillingCommandGroupDependencies } from '@/cli/infra/commands/billing/index';

/**
 * Factory interface for creating command group dependencies
 */
export interface DependencyFactory {
  createSiteCommandGroupDependencies(): SiteCommandGroupDependencies;
  createContentCommandGroupDependencies(): ContentCommandGroupDependencies;
  createUiCommandGroupDependencies(): UiCommandGroupDependencies;
  createAssetCommandGroupDependencies(): AssetCommandGroupDependencies;
  createLoginCommandGroupDependencies(): LoginCommandGroupDependencies;
  createCredentialsCommandGroupDependencies(): CredentialsCommandGroupDependencies;
  createInitCommandGroupDependencies(): InitCommandGroupDependencies;
  createFrontendCommandGroupDependencies(): FrontendCommandGroupDependencies;
  createCurlCommandGroupDependencies(): CurlCommandGroupDependencies;
  createCacheCommandGroupDependencies(): CacheCommandGroupDependencies;
  createWsCommandGroupDependencies(): WsCommandGroupDependencies;
  createPushCommandGroupDependencies(): PushCommandGroupDependencies;
  createProjectCommandGroupDependencies(): ProjectCommandGroupDependencies;
  createBriefCommandGroupDependencies(): BriefCommandGroupDependencies;
  createKbCommandGroupDependencies(): KbCommandGroupDependencies;
  createFormatCommandGroupDependencies(): FormatCommandGroupDependencies;
  createApiCommandGroupDependencies(): ApiCommandGroupDependencies;
  createTaskCommandGroupDependencies(): TaskCommandGroupDependencies;
  createEventCommandGroupDependencies(): EventCommandGroupDependencies;
  createStoreCommandGroupDependencies(): StoreCommandGroupDependencies;
  createFilesCommandGroupDependencies(): FilesCommandGroupDependencies;
  createChartCommandDependencies(): ChartCommandDependencies;
  createLedgerCommandDependencies(): LedgerCommandDependencies;
  createUserPoolCommandGroupDependencies(): UserPoolCommandGroupDependencies;
  createPresetCommandGroupDependencies(): PresetCommandGroupDependencies;
  createUserCommandGroupDependencies(): UserCommandGroupDependencies;
  createEnvCommandGroupDependencies(): EnvCommandGroupDependencies;
  createDevCommandGroupDependencies(): DevCommandGroupDependencies;
  createCloudCommandGroupDependencies(): CloudCommandGroupDependencies;
  createDeployCommandGroupDependencies(): DeployCommandGroupDependencies;
  createBillingCommandGroupDependencies(): BillingCommandGroupDependencies;
}
