import type { LocalEventDelivery, WhatsAppNumber, WhatsAppStage, WhatsAppTemplateReview } from '@walde.ai/sdk';

/** The stage a number is taken from, with the name of its project. */
export interface WhatsAppMove {
  readonly phoneNumber: string;
  readonly projectName: string;
  readonly fromStage: string;
  readonly toStage: string;
}

/** A number that a stage has already, under the identifier it would lose. */
export interface WhatsAppRename {
  readonly phoneNumber: string;
  readonly stage: string;
  readonly fromIdentifier: string;
  readonly toIdentifier: string;
}

/** The templates of a stage in the account of one of its numbers. */
export interface WhatsAppNumberTemplates {
  readonly identifier: string;
  readonly templates: readonly WhatsAppTemplateReview[];
}

/** Output and the prompts of `walde whatsapp`. */
export interface IWhatsAppPresenter {
  presentStatus(projectName: string, stages: readonly WhatsAppStage[]): void;
  /** `status --json`: what the API answered. */
  presentStatusJson(stages: readonly WhatsAppStage[]): void;
  /** Whether a terminal is attached to stdin, to answer the prompt. */
  hasTerminal(): boolean;
  confirmMove(move: WhatsAppMove): Promise<boolean>;
  confirmRename(rename: WhatsAppRename): Promise<boolean>;
  /** After a no to either prompt. */
  presentMoveDeclined(): void;
  presentUsed(input: { readonly stage: string; readonly identifier: string; readonly number: WhatsAppNumber }): void;
  presentReleased(input: { readonly stage: string; readonly identifier: string }): void;
  /** `receive`: how each task ended that got the message. */
  presentReceived(delivered: readonly LocalEventDelivery[]): void;
  presentTemplates(stage: string, numbers: readonly WhatsAppNumberTemplates[]): void;
  /** `fileName` is relative to the project root. */
  presentTemplateCreated(fileName: string): void;
  /** `Error: <message>`; exits 1. */
  presentError(error: Error): void;
}
