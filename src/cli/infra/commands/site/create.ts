import { Command } from 'commander';
import { isLocale, type Locale, type CredentialsProvider } from '@walde.ai/sdk';
import { CommandSiteCreate } from '@/cli/domain/interactors/command-site-create';
import { Runtime } from '@/cli/infra/runtime';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { ISitePresenter } from '@/cli/domain/ports/presenters/i-site-presenter';
import { UserError } from '@/cli/domain/exceptions';
import { getStageFromCommand } from '../common-options';

export type SiteCreateDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: ISitePresenter;
};

/**
 * Creates the site create command
 */
export function createCreateCommand(deps: SiteCreateDependencies): Command {
  const command = new Command('create');
  
  command
    .description('Create a new site')
    .argument('[site-name]', 'Name for the new site')
    .requiredOption('--region <region>', 'AWS region for site resources (e.g., us-east-1)')
    .option('--locale <code>', 'Primary language of the site (e.g., it-it); the site has none when omitted')
    .option('--wait <timeout-seconds>', 'Wait for completion with timeout in seconds')
    .action(async (siteName: string | undefined, options: { region: string; locale?: string; wait?: string }, command: Command) => {
      const waitSeconds = options.wait === undefined ? undefined : Number(options.wait);
      await executeSiteCreate(deps, { siteName, region: options.region, waitSeconds, locale: options.locale, stage: getStageFromCommand(command) });
    });

  return command;
}

async function executeSiteCreate(
  deps: SiteCreateDependencies,
  { siteName, region, waitSeconds, locale, stage }: { siteName?: string; region: string; waitSeconds?: number; locale?: string; stage?: string }
): Promise<void> {
  if (waitSeconds !== undefined && (!Number.isFinite(waitSeconds) || waitSeconds <= 0)) {
    throw new Error('--wait must be a positive number of seconds');
  }
  // The flag is validated before any network call.
  if (locale !== undefined && !isLocale(locale)) {
    throw new UserError(`--locale must be one of the supported locale codes (for example it-it), but '${locale}' is not.`);
  }
  const declaredLocale: Locale | undefined = locale !== undefined && isLocale(locale) ? locale : undefined;
  const runtime = new Runtime();
  await runtime.run(async () => {
    const commandSiteCreate = new CommandSiteCreate(
      deps.credentialsProvider,
      deps.presenter,
      deps.configLoader
    );

    await commandSiteCreate.execute({ siteName, region, waitSeconds, locale: declaredLocale, stage });
  });
}
