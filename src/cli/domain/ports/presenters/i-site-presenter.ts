import { Site } from '@walde.ai/sdk';
import { CertificateAssociation, CertificateAssociationReason } from '@walde.ai/sdk';

/** A wait for a site that ended before the platform did. `stateError` says why the state is not known. */
export interface UnfinishedSiteWait {
  readonly siteId: string;
  readonly stateError: string | null;
  /** The command that shows the state of the site. */
  readonly listCommand: string;
}

/** A setup or a deletion that failed: the site stays until somebody deletes it. */
export interface FailedSiteWait {
  readonly siteId: string;
  readonly deleteCommand: string;
}

export interface ISitePresenter {
  requestSiteName(): Promise<string>;
  requestSiteSelection(sites: Site[]): Promise<string>;
  presentDisambiguationNotice(count: number, name: string): void;
  startLoading(message: string): void;
  stopLoading(): void;
  presentSites(sites: Site[]): void;
  presentSiteCreated(site: Site): void;
  presentCertificateAssociationSuccess(): void;
  presentCertificateAssociationPartial(site: Site, associations: Record<string, CertificateAssociation>): void;
  presentCustomDomainAdded(site: Site, domain: string): void;
  presentError(message: string): void;
  presentSetupUnfinished(wait: UnfinishedSiteWait): void;
  presentSetupFailed(wait: FailedSiteWait): void;
  /** Somebody deleted the site while the command waited for its setup. */
  presentDeletedMeanwhile(siteId: string): void;
  requestDeleteConfirmation(siteId: string): Promise<boolean>;
  presentDeletionRequested(siteId: string): void;
  presentAlreadyDeleted(siteId: string): void;
  presentSiteDeleted(): void;
  presentDeletionUnfinished(wait: UnfinishedSiteWait): void;
  presentDeletionFailed(wait: FailedSiteWait): void;
  presentDeletionCancelled(): void;
}
