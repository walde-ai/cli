import { MakeWaldeAdmin, CredentialsProvider, SiteState, type Locale } from '@walde.ai/sdk';
import { ISitePresenter } from '@/cli/domain/ports/presenters/i-site-presenter';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { commandOnSite } from '@/cli/domain/utils/command-on-site';
import { WaitForSite } from './wait-for-site';

export interface CommandSiteCreateOptions {
  /** Asked for when it is missing. */
  readonly siteName?: string;
  readonly region: string;
  /** Without it the command ends once the platform has accepted the site. */
  readonly waitSeconds?: number;
  /** The site's primary language. Without it the site is created without one. */
  readonly locale?: Locale;
  /** The `--stage` of the run, for the commands it names. */
  readonly stage?: string;
}

/**
 * Command interactor for site create operation.
 *
 * Creates a site and, with `waitSeconds`, polls until its setup ends,
 * displaying a spinner meanwhile. The site exists from the first answer on, so
 * no end of the wait advises to create it again (#2613).
 */
export class CommandSiteCreate {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly presenter: ISitePresenter,
    private readonly configLoader: ILoadConfig
  ) {}

  async execute({ siteName, region, waitSeconds, locale, stage }: CommandSiteCreateOptions): Promise<void> {
    try {
      const finalSiteName = siteName !== undefined ? siteName : await this.presenter.requestSiteName();

      this.presenter.startLoading('Creating site...');

      const config = await this.configLoader.execute();
      const walde = MakeWaldeAdmin({ 
        credentialsProvider: this.credentialsProvider,
        endpoint: config.settings.endpoint,
        clientId: config.settings.clientId,
        region: config.settings.region,
        s3ClientFactory: config.s3ClientFactory
      });

      const createResult = await walde.sites().create({ name: finalSiteName, region, defaultLocale: locale }).resolve();

      if (createResult.isErr()) {
        this.presenter.stopLoading();
        this.presenter.presentError(createResult.unwrapErr());
        return;
      }

      const createdSite = createResult.unwrap();
      if (!('id' in createdSite) || !('name' in createdSite)) {
        this.presenter.stopLoading();
        this.presenter.presentError('Unexpected result type from site creation');
        return;
      }

      this.presenter.stopLoading();
      if (waitSeconds === undefined) {
        this.presenter.presentSiteCreated(createdSite);
        return;
      }

      this.presenter.startLoading('Provisioning site resources...');
      const site = walde.site({ id: createdSite.id });
      const end = await new WaitForSite().execute({ ready: site.ready({ timeoutMs: waitSeconds * 1000 }), read: site.get(), target: SiteState.UPDATED });
      this.presenter.stopLoading();

      const listCommand = commandOnSite(['walde', 'site', 'list'], { stage });
      if (end.kind === 'settled' && end.site.state === SiteState.DELETED) {
        this.presenter.presentDeletedMeanwhile(createdSite.id);
      } else if (end.kind === 'settled') {
        this.presenter.presentSiteCreated(end.site);
      } else if (end.kind === 'failed') {
        this.presenter.presentSetupFailed({
          siteId: createdSite.id,
          deleteCommand: commandOnSite(['walde', 'site', 'delete', '--id', createdSite.id], { stage }),
        });
      } else if (end.beingDeleted) {
        this.presenter.presentDeletionUnfinished({ siteId: createdSite.id, stateError: null, listCommand });
      } else {
        this.presenter.presentSetupUnfinished({ siteId: createdSite.id, stateError: end.stateError, listCommand });
      }
    } catch (error) {
      this.presenter.stopLoading();
      this.presenter.presentError(error instanceof Error ? error.message : 'Unknown error');
    }
  }
}
