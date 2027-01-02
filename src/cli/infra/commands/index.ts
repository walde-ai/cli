import { Command } from 'commander';
import { createLoginCommandGroup } from './login/index';
import { createCredentialsCommandGroup } from './credentials/index';
import { createCurlCommandGroup } from './curl/index';
import { createSiteCommandGroup } from './site/index';
import { createContentCommandGroup } from './content/index';
import { createFormatCommandGroup } from './format/index';
import { createInitCommandGroup } from './init/index';
import { createUiCommandGroup } from './ui/index';
import { createFrontendCommandGroup } from './frontend/index';
import { createAssetCommandGroup } from './asset/index';
import { createCacheCommandGroup } from './cache/index';
import { createWsCommandGroup } from './ws/index';
import { createPushCommandGroup } from './push/index';
import { createProjectCommandGroup } from './project/index';
import { createBriefCommandGroup } from './brief/index';
import { createKbCommandGroup } from './kb/index';
import { createApiCommandGroup } from './api/index';
import { createTaskCommandGroup } from './task/index';
import { createAgentCommandGroup } from './agent/index';
import { createSkillCommandGroup } from './skill/index';
import { createToolCommandGroup } from './tool/index';
import { createEventCommandGroup } from './event/index';
import { createStoreCommandGroup } from './store/index';
import { createWorkflowCommandGroup } from './workflow/index';
import { createFeedCommandGroup } from './feed/index';
import { createFilesCommandGroup } from './files/index';
import { createCaseCommandGroup } from './case/index';
import { createChartCommandGroup } from './chart/index';
import { createAccountCommandGroup } from './account/index';
import { createLedgerCommandGroup } from './ledger/index';
import { createUserPoolCommandGroup } from './user-pool/index';
import { createPresetCommandGroup } from './preset/index';
import { createUserCommand } from './user/index';
import { createEnvCommandGroup } from './env/index';
import { createDevCommandGroup } from './dev/index';
import { createCloudCommandGroup } from './cloud/index';
import { createDeployCommandGroup } from './deploy/index';
import { createBillingCommandGroup } from './billing/index';
import { createGitHubCommandGroup } from './github/index';
import { createMemberCommandGroup } from './member/index';
import { createStripeCommandGroup } from './stripe/index';
import { createWhatsAppCommandGroup } from './whatsapp/index';
import { createLinkedAccountCommandGroup } from './linked-account/index';
import { DependencyFactory } from '@/cli/infra/factories/dependency-factory';
import { withCommonOptions } from './common-options';

// Import version - this will be resolved at build time
import packageJson from '../../../../package.json' with { type: 'json' };

/**
 * Create and configure the CLI program
 */
export function createProgram(factory: DependencyFactory): Command {
  const program = new Command();

  program
    .name('walde')
    .description('CLI tool for Walde - create sites, content, and deploy UI')
    .version(packageJson.version);

  program.addCommand(withCommonOptions(createLoginCommandGroup(factory.createLoginCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createCredentialsCommandGroup(factory.createCredentialsCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createCurlCommandGroup(factory.createCurlCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createSiteCommandGroup(factory.createSiteCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createContentCommandGroup(factory.createContentCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createFormatCommandGroup(factory.createFormatCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createInitCommandGroup(factory.createInitCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createUiCommandGroup(factory.createUiCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createFrontendCommandGroup(factory.createFrontendCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createAssetCommandGroup(factory.createAssetCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createCacheCommandGroup(factory.createCacheCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createWsCommandGroup(factory.createWsCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createPushCommandGroup(factory.createPushCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createProjectCommandGroup(factory.createProjectCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createBriefCommandGroup(factory.createBriefCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createKbCommandGroup(factory.createKbCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createApiCommandGroup(factory.createApiCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createTaskCommandGroup(factory.createTaskCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createAgentCommandGroup(factory.createAgentCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createSkillCommandGroup(factory.createSkillCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createToolCommandGroup(factory.createToolCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createEventCommandGroup(factory.createEventCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createWorkflowCommandGroup(factory.createWorkflowCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createStoreCommandGroup(factory.createStoreCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createFilesCommandGroup(factory.createFilesCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createCaseCommandGroup(factory.createCaseCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createFeedCommandGroup(factory.createFeedCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createChartCommandGroup(factory.createChartCommandDependencies())));
  program.addCommand(withCommonOptions(createAccountCommandGroup(factory.createChartCommandDependencies())));
  program.addCommand(withCommonOptions(createLedgerCommandGroup(factory.createLedgerCommandDependencies())));
  program.addCommand(withCommonOptions(createUserPoolCommandGroup(factory.createUserPoolCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createPresetCommandGroup(factory.createPresetCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createUserCommand(factory.createUserCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createEnvCommandGroup(factory.createEnvCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createDevCommandGroup(factory.createDevCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createCloudCommandGroup(factory.createCloudCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createDeployCommandGroup(factory.createDeployCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createBillingCommandGroup(factory.createBillingCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createGitHubCommandGroup(factory.createGitHubCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createMemberCommandGroup(factory.createMemberCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createWhatsAppCommandGroup(factory.createWhatsAppCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createStripeCommandGroup(factory.createStripeCommandGroupDependencies())));
  program.addCommand(withCommonOptions(createLinkedAccountCommandGroup(factory.createLinkedAccountCommandGroupDependencies())));

  return program;
}
