import type { CaseParams, LocalWorkflowsFuture, SiteCaseFuture, SiteCasesFuture, SiteCloudVersionsFuture } from '@walde.ai/sdk';

/** What a command says about the place of its cases. */
export interface CaseTargetOptions {
  readonly siteId?: string;
  readonly target?: string;
  /** Whether the cases are those of `walde dev`. The two options below are only for them. */
  readonly local?: boolean;
  readonly targetPath?: string;
  readonly port?: number;
}

/** Where the cases of a command are, as the chains that reach them. */
export interface CaseTarget {
  /** The id of the site, or null for the cases of `walde dev`. */
  readonly siteId: string | null;
  cases(): SiteCasesFuture;
  case(params: CaseParams): SiteCaseFuture;
}

/** The cases of a deployed site, with what only a site has. */
export interface SiteCaseTarget extends CaseTarget {
  readonly siteId: string;
  /** The versions that the steps of workflows run. */
  versions(): SiteCloudVersionsFuture;
}

/** The cases of `walde dev`, with what only a developer can do to them. */
export interface LocalCaseTarget extends CaseTarget {
  readonly siteId: null;
  readonly workflows: Pick<LocalWorkflowsFuture, 'skip' | 'answer' | 'startFromTrigger'>;
}

/** Finds the place that the options of a command, or its workspace, name. */
export interface ICaseTargetResolver<TTarget extends CaseTarget = CaseTarget> {
  resolve(options: CaseTargetOptions): Promise<TTarget>;
}
