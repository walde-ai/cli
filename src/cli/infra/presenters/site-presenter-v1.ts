import Table from 'cli-table3';
import { FailedSiteWait, ISitePresenter, UnfinishedSiteWait } from '@/cli/domain/ports/presenters/i-site-presenter';
import { ISpinnerComponent } from '@/cli/domain/ports/presenters/components/i-spinner-component';
import { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { PresenterConfig } from '@/cli/domain/ports/presenters/presenter-config';
import { Site, SiteState } from '@walde.ai/sdk';
import { CertificateAssociation, CertificateAssociationReason } from '@walde.ai/sdk';
import { CliTheme } from './cli-theme';

/**
 * Maps a non-associated domain's reason to the retry guidance printed
 * beside its status — the same vocabulary split the hub modal uses, in the
 * CLI's phrasing. Unknown reasons fall back to the "still validating"
 * sentence so an unexpected server value never renders as a hard failure.
 */
export function certificateAssociationPhrase(reason: CertificateAssociationReason): string {
  if (reason === 'certificate-not-found' || reason === 'distribution-not-found') {
    return 'verification problem — contact support';
  }
  return 'still validating, wait for DNS propagation and retry';
}

export class SitePresenterV1 implements ISitePresenter {
  constructor(
    private readonly spinner: ISpinnerComponent,
    private readonly prompt: IPromptComponent,
    private readonly config: PresenterConfig
  ) {}

  public async requestSiteName(): Promise<string> {
    return this.prompt.text('Site name (optional):', { flag: 'the [site-name] argument' });
  }

  public async requestSiteSelection(sites: Site[]): Promise<string> {
    const choices = sites.map(site => ({
      name: `${site.name} (${site.id})`,
      value: site.id
    }));

    return this.prompt.select('Select a site:', choices, { flag: '--id <siteId> or --name <name>' });
  }

  public presentDisambiguationNotice(count: number, name: string): void {
    console.log(CliTheme.soft(`Found ${count} sites with name "${name}".`));
  }

  public startLoading(message: string): void {
    this.spinner.start(message);
  }

  public stopLoading(): void {
    this.spinner.stop();
  }

  public presentSites(sites: Site[]): void {
    if (sites.length === 0) {
      console.log(CliTheme.soft('No sites found.'));
      return;
    }

    const table = new Table({
      head: ['', CliTheme.accent('ID'), CliTheme.accent('Name'), CliTheme.accent('Region'), CliTheme.accent('State'), CliTheme.accent('URL'), CliTheme.accent('Custom Domains')],
      style: {
        head: [],
        border: [],
        'padding-left': 0,
        'padding-right': 2
      },
      chars: {
        'top': '', 'top-mid': '', 'top-left': '', 'top-right': '',
        'bottom': '', 'bottom-mid': '', 'bottom-left': '', 'bottom-right': '',
        'left': '', 'left-mid': '', 'mid': '', 'mid-mid': '',
        'right': '', 'right-mid': '', 'middle': ' '
      }
    });

    const lineNumWidth = String(sites.length).length + 2;

    sites.forEach((site, index) => {
      const stateColor = site.state === SiteState.UPDATED ? CliTheme.accent : CliTheme.soft;
      const lineNum = String(index + 1).padStart(lineNumWidth - 1);

      table.push([
        CliTheme.soft(lineNum),
        CliTheme.body(site.id),
        CliTheme.body(site.name),
        CliTheme.body(site.region || CliTheme.soft('—')),
        stateColor(site.state),
        CliTheme.body(site.url.isSome() ? site.url.value : 'Pending'),
        CliTheme.body(this.formatCustomDomainsSummary(site))
      ]);
    });

    console.log(table.toString());
    console.log(CliTheme.soft(`\nTotal: ${sites.length} site${sites.length === 1 ? '' : 's'}`));
  }

  public presentSiteCreated(site: Site): void {
    console.log(CliTheme.accent(`✓ Site created successfully!`));
    console.log();
    console.log(CliTheme.body(`  ID:              ${site.id}`));
    console.log(CliTheme.body(`  Name:            ${site.name}`));
    console.log(CliTheme.body(`  Region:          ${site.region || 'N/A'}`));
    console.log(CliTheme.body(`  Primary language:  ${site.defaultLocale.isSome() ? site.defaultLocale.value : 'Not set'}`));
    console.log(CliTheme.body(`  URL:             ${site.url.isSome() ? site.url.value : 'Pending'}`));
    console.log(CliTheme.body(`  Custom Domains:  ${this.formatCustomDomainsSummary(site)}`));
  }

  public presentCertificateAssociationSuccess(): void {
    console.log(CliTheme.accent('✓ All custom domains verified and certificates associated.'));
  }

  public presentCertificateAssociationPartial(site: Site, associations: Record<string, CertificateAssociation>): void {
    const domains = site.customDomains || [];
    for (const cd of domains) {
      const association = associations[cd.domain];
      const isVerified = cd.status.toString() === 'VERIFIED';
      const statusColor = isVerified ? CliTheme.accent : CliTheme.soft;
      if (association !== undefined && !association.associated) {
        console.log(CliTheme.body(`  ${cd.domain}: ${statusColor(cd.status.toString())} — ${certificateAssociationPhrase(association.reason)}`));
      } else {
        console.log(CliTheme.body(`  ${cd.domain}: ${statusColor(cd.status.toString())}`));
      }
    }
    console.log();
    console.log(CliTheme.soft('  Some domains are still pending. Wait for DNS propagation and retry.'));
  }

  public presentCustomDomainAdded(site: Site, domain: string): void {
    const cd = site.customDomains?.find(d => d.domain === domain);

    console.log(CliTheme.accent('✓ Custom domain added successfully!'));
    console.log();
    console.log(CliTheme.body(`  Domain:  ${domain}`));
    console.log(CliTheme.body(`  Status:  ${cd ? cd.status : 'PROVISIONING'}`));

    if (cd && cd.requiredDnsEntries && cd.requiredDnsEntries.length > 0) {
      console.log();
      console.log(CliTheme.body('  Required DNS entries:'));
      console.log();

      // Header row
      console.log(`     ${CliTheme.accent('Entry')}${' '.repeat(29)}${CliTheme.accent('Type')}    ${CliTheme.accent('Value')}${' '.repeat(30)}${CliTheme.accent('Role')}`);

      cd.requiredDnsEntries.forEach((entry, index) => {
        const lineNum = CliTheme.soft(`${index + 1}`);
        console.log(`  ${lineNum}  ${CliTheme.body(entry.entry.padEnd(34))}${CliTheme.body(entry.type.padEnd(8))}${CliTheme.body(entry.value.padEnd(35))}${CliTheme.body(entry.role)}`);
      });

      console.log();
      console.log(CliTheme.body('  Create these DNS entries in your DNS provider, then run:'));
      console.log(CliTheme.body(`    walde site associate-certificates ${site.id}`));
    }
  }

  public presentError(message: string): void {
    console.error(CliTheme.error(`✗ Error: ${message}`));
    process.exitCode = 1;
  }

  public presentSetupUnfinished({ siteId, stateError, listCommand }: UnfinishedSiteWait): void {
    if (stateError === null) {
      console.error(CliTheme.body(`The time given with --wait is over, and the site ${siteId} is still being set up. The setup goes on.`));
      console.error(CliTheme.body(`See its state with: ${listCommand}`));
    } else {
      this.presentUnknownState(siteId, stateError);
      console.error(CliTheme.body(`The site exists. See its state with: ${listCommand}`));
    }
    process.exitCode = 1;
  }

  public presentSetupFailed({ siteId, deleteCommand }: FailedSiteWait): void {
    console.error(CliTheme.error(`✗ The setup of the site ${siteId} failed. The site exists, but it is not ready for use.`));
    console.error(CliTheme.body(`Contact Walde support with this id, or delete the site: ${deleteCommand}`));
    process.exitCode = 1;
  }

  public presentDeletedMeanwhile(siteId: string): void {
    console.error(CliTheme.error(`✗ The site ${siteId} was deleted while this command waited for it.`));
    process.exitCode = 1;
  }

  public async requestDeleteConfirmation(siteId: string): Promise<boolean> {
    return this.prompt.confirm(`Are you sure you want to delete site ${siteId} with all its cases, their runs, comments and files? This cannot be undone.`, false, { skipFlag: '--confirm' });
  }

  public presentDeletionRequested(siteId: string): void {
    console.log(CliTheme.accent(`✓ Site deletion requested: ${siteId}`));
  }

  public presentAlreadyDeleted(siteId: string): void {
    console.log(CliTheme.soft(`Site ${siteId} is already deleted; nothing to do.`));
  }

  public presentSiteDeleted(): void {
    console.log(CliTheme.accent('✓ Site deleted'));
  }

  public presentDeletionUnfinished({ siteId, stateError, listCommand }: UnfinishedSiteWait): void {
    if (stateError === null) {
      console.error(CliTheme.body(`The time given with --wait is over, and the site ${siteId} is still being deleted. The deletion goes on.`));
    } else {
      this.presentUnknownState(siteId, stateError);
    }
    console.error(CliTheme.body(`The list of sites names it until it is gone: ${listCommand}`));
    process.exitCode = 1;
  }

  public presentDeletionFailed({ siteId, deleteCommand }: FailedSiteWait): void {
    console.error(CliTheme.error(`✗ The deletion of the site ${siteId} failed. The site still exists, but parts of it may be gone.`));
    console.error(CliTheme.body(`Delete it again with: ${deleteCommand}`));
    console.error(CliTheme.body('If that fails too, contact Walde support with this id.'));
    process.exitCode = 1;
  }

  public presentDeletionCancelled(): void {
    console.log(CliTheme.soft('Deletion cancelled.'));
  }

  private presentUnknownState(siteId: string, stateError: string): void {
    console.error(CliTheme.body(`The wait for the site ${siteId} ended, and its state could not be read: ${stateError}`));
  }

  private formatCustomDomainsSummary(site: Site): string {
    const domains = site.customDomains;
    if (!domains || domains.length === 0) {
      return '(none)';
    }

    const verified = domains.filter(d => d.status.toString() === 'VERIFIED').length;
    const pending = domains.filter(d => d.status.toString() === 'VERIFICATION_PENDING').length;
    const provisioning = domains.filter(d => d.status.toString() === 'PROVISIONING').length;

    const parts: string[] = [];
    if (verified > 0) parts.push(`${verified} verified`);
    if (pending > 0) parts.push(`${pending} pending`);
    if (provisioning > 0) parts.push(`${provisioning} provisioning`);
    return parts.join(', ');
  }
}
