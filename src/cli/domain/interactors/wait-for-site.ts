import { SiteState, type Result, type Site } from '@walde.ai/sdk';

interface SiteRead {
  resolve(): Promise<Result<Site, string>>;
}

export interface SiteWait {
  /** `ready({ timeoutMs })` of the site. */
  readonly ready: SiteRead;
  /** `get()` of the same site. */
  readonly read: SiteRead;
  /** The state the command waits for. */
  readonly target: SiteState;
}

export type SiteWaitEnd =
  /** The site has the state the command waited for, or `DELETED`, when somebody deleted it meanwhile. */
  | { readonly kind: 'settled'; readonly site: Site }
  /** The platform gave up: the site is in `ERROR`. */
  | { readonly kind: 'failed' }
  /** The time is over and the platform is still at work, on a deletion or on a setup, or `stateError` says why nobody knows. */
  | { readonly kind: 'unfinished'; readonly beingDeleted: boolean; readonly stateError: string | null };

/**
 * Waits for a site and tells how the wait ended. `ready()` answers a failure
 * and the end of its time with a text each, so after either one the state of
 * the site decides, not the wording (#2613). A success can be a site that was
 * deleted meanwhile, because such a site has come to rest too (#2619).
 */
export class WaitForSite {
  async execute({ ready, read, target }: SiteWait): Promise<SiteWaitEnd> {
    const waited = await ready.resolve();
    if (waited.isOk()) {
      return { kind: 'settled', site: waited.unwrap() };
    }

    let site: Site;
    try {
      const current = await read.resolve();
      if (current.isErr()) {
        return { kind: 'unfinished', beingDeleted: false, stateError: current.unwrapErr() };
      }
      site = current.unwrap();
    } catch (error) {
      return { kind: 'unfinished', beingDeleted: false, stateError: error instanceof Error ? error.message : String(error) };
    }

    if (site.state === target || site.state === SiteState.DELETED) {
      return { kind: 'settled', site };
    }
    if (site.state === SiteState.ERROR) {
      return { kind: 'failed' };
    }
    return { kind: 'unfinished', beingDeleted: site.state === SiteState.DELETE_REQUESTED, stateError: null };
  }
}
