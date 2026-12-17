import type { SiteTaskError } from '@walde.ai/sdk';

export interface ICloudErrorPresenter {
  /** The failure behind the id; as JSON alone when `json` is set. */
  presentTaskError(error: SiteTaskError, options: { json: boolean }): void;
  /** No failure line carries the id: a miss, exit code 1. */
  presentNotFound(input: { siteId: string; errorId: string; lookbackDays: number }): void;
  /** Any other refusal, as the API worded it: exit code 1. */
  presentError(message: string): void;
}
