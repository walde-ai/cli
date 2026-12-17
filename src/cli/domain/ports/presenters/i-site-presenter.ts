import { Site } from '@walde.ai/sdk';
import { CertificateAssociation, CertificateAssociationReason } from '@walde.ai/sdk';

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
  presentProvisioningFailed(): void;
  requestDeleteConfirmation(siteId: string): Promise<boolean>;
  presentDeletionRequested(siteId: string): void;
  presentAlreadyDeleted(siteId: string): void;
  presentSiteDeleted(): void;
  presentDeletionFailed(): void;
  presentDeletionCancelled(): void;
}
