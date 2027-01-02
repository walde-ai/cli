import type { StripeConnection, StripeStage } from '@walde.ai/sdk';

/** Output and the prompts of `walde stripe`. */
export interface IStripePresenter {
  /** Asks for the secret or restricted key without showing it. */
  promptSecretKey(): Promise<string>;
  promptPublishableKey(): Promise<string>;
  presentConnected(connection: StripeConnection): void;
  /** Asks whether the stage may charge real cards. Without a terminal it fails and names `--yes`. */
  confirmLive(stage: string): Promise<boolean>;
  /** After a no to the question. */
  presentDeclined(): void;
  presentUsed(input: { readonly stage: string; readonly connection: StripeConnection }): void;
  presentReleased(input: { readonly stage: string }): void;
  presentStatus(projectName: string, stages: readonly StripeStage[]): void;
  /** `status --json`: what the API answered. */
  presentStatusJson(stages: readonly StripeStage[]): void;
  /** `Error: <message>`; exits 1. */
  presentError(error: Error): void;
}
