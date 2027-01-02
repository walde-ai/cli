import { formatPhoneNumber } from '@walde.ai/sdk';
import type { LocalEventDelivery, WhatsAppNumber, WhatsAppNumberProblem, WhatsAppNumberState, WhatsAppStage, WhatsAppTemplateReview, WhatsAppTemplateStatus } from '@walde.ai/sdk';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { IWhatsAppPresenter, WhatsAppMove, WhatsAppNumberTemplates, WhatsAppRename } from '@/cli/domain/ports/presenters/i-whatsapp-presenter';

import { CliTheme } from './cli-theme';
import { describeDelivery } from './event-emit-presenter-v1';

const STATE_WORDS: Readonly<Record<WhatsAppNumberState, string>> = {
  registering: 'not connected yet',
  'pin-required': 'PIN needed',
  active: 'connected',
  'access-lost': 'disconnected',
  disabled: 'disabled by Meta',
  suspended: 'stopped by Walde',
};

const PROBLEM_WORDS: Readonly<Record<WhatsAppNumberProblem, string>> = {
  'payment-missing': 'no payment method at Meta',
  'name-declined': 'name not approved by Meta',
  restricted: 'restricted by Meta',
};

const REVIEW_WORDS: Readonly<Record<WhatsAppTemplateStatus, string>> = {
  submitting: 'not at Meta yet',
  'in-review': 'in review',
  approved: 'approved',
  rejected: 'rejected',
  paused: 'paused by Meta',
  disabled: 'disabled by Meta',
};

/** What Meta said about a text, and whether an earlier one is still sent. */
export function whatsappTemplateWords({ approvedBody, rejectionReason, status }: Pick<WhatsAppTemplateReview, 'approvedBody' | 'rejectionReason' | 'status'>): string {
  const words = `${approvedBody === '' ? '' : 'approved, change '}${REVIEW_WORDS[status]}`;
  return rejectionReason === '' ? words : `${words}: ${rejectionReason}`;
}

/** The rows of `walde whatsapp template list`, with the identifier first when the stage has several numbers. */
export function whatsappTemplateRows(numbers: readonly WhatsAppNumberTemplates[]): string[] {
  const rows = numbers.flatMap(({ identifier, templates }) => templates.map((template) => (
    [...(numbers.length > 1 ? [identifier] : []), template.name, template.language, whatsappTemplateWords(template)])));
  const widthOf = (column: number): number => Math.max(...rows.map((row) => row[column]!.length));
  return rows.map((row) => row.map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widthOf(column)))).join('  '));
}

/** What a number's row says: its state, or what stops the messages of an active one. */
export function whatsappNumberWords({ state, problems }: Pick<WhatsAppNumber, 'state' | 'problems'>): string {
  return state === 'active' && problems.length > 0 ? problems.map((problem) => PROBLEM_WORDS[problem]).join(', ') : STATE_WORDS[state];
}

/** The rows of `walde whatsapp status`, one for each number and one for each stage without any, in aligned columns. */
export function whatsappStatusRows(stages: readonly WhatsAppStage[]): string[] {
  const numbered = stages.flatMap(({ stage, numbers }) => numbers.map(({ identifier, number }) => (
    [stage, identifier, formatPhoneNumber(number.phoneNumber), number.displayName, whatsappNumberWords(number)])));
  const stageWidth = Math.max(0, ...stages.map(({ stage }) => stage.length));
  const widthOf = (column: number): number => (column === 0 ? stageWidth : Math.max(...numbered.map((row) => row[column]!.length)));
  const lineOf = (row: readonly string[]): string => row.map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widthOf(column)))).join('   ');
  return stages.flatMap(({ stage, numbers }) => (
    numbers.length === 0 ? [`${stage.padEnd(stageWidth)}   no number`] : numbered.filter(([name]) => name === stage).map(lineOf)));
}

/** The lines of `walde whatsapp`. An error goes to stderr as `Error: <sentence>` and sets exit code 1. */
export class WhatsAppPresenterV1 implements IWhatsAppPresenter {
  constructor(private readonly io: {
    readonly prompt: IPromptComponent;
    readonly stdinIsTerminal: () => boolean;
    readonly write: (text: string) => void;
    readonly writeError: (text: string) => void;
  }) {}

  presentStatus(projectName: string, stages: readonly WhatsAppStage[]): void {
    this.line(CliTheme.soft(`Project: ${projectName}`));
    for (const row of whatsappStatusRows(stages)) this.line(row);
  }

  presentStatusJson(stages: readonly WhatsAppStage[]): void {
    this.line(JSON.stringify({ stages }));
  }

  hasTerminal(): boolean {
    return this.io.stdinIsTerminal();
  }

  async confirmMove({ phoneNumber, projectName, fromStage, toStage }: WhatsAppMove): Promise<boolean> {
    return await this.io.prompt.confirm(`${formatPhoneNumber(phoneNumber)} is used by ${projectName} ${fromStage}. Move it to ${toStage}?`, false, { skipFlag: '--move' });
  }

  async confirmRename({ phoneNumber, stage, fromIdentifier, toIdentifier }: WhatsAppRename): Promise<boolean> {
    return await this.io.prompt.confirm(
      `${stage} uses ${formatPhoneNumber(phoneNumber)} as ${fromIdentifier}. Rename it to ${toIdentifier}? Code that uses ${fromIdentifier} stops sending.`, false, { skipFlag: '--move' });
  }

  presentMoveDeclined(): void {
    this.line(CliTheme.soft('Nothing changed.'));
  }

  presentUsed({ stage, identifier, number }: { readonly stage: string; readonly identifier: string; readonly number: WhatsAppNumber }): void {
    this.line(`${CliTheme.accent(stage)} receives and sends on ${formatPhoneNumber(number.phoneNumber)} (${identifier}).`);
  }

  presentReleased({ stage, identifier }: { readonly stage: string; readonly identifier: string }): void {
    this.line(`${CliTheme.accent(stage)} no longer uses the number ${identifier}.`);
  }

  presentReceived(delivered: readonly LocalEventDelivery[]): void {
    for (const delivery of delivered) this.line(`${delivery.task}/${delivery.triggerId}: ${describeDelivery(delivery)}`);
  }

  presentTemplates(stage: string, numbers: readonly WhatsAppNumberTemplates[]): void {
    if (numbers.length === 0) {
      this.line(`${stage} has no WhatsApp number, so none of its templates is at Meta. Give it one with walde whatsapp use.`);
      return;
    }
    const rows = whatsappTemplateRows(numbers);
    for (const row of rows.length === 0 ? [`The code of ${stage} defines no WhatsApp template.`] : rows) this.line(row);
  }

  presentTemplateCreated(fileName: string): void {
    this.line(`Created ${fileName}`);
  }

  presentError(error: Error): void {
    this.io.writeError(`${CliTheme.error(`Error: ${error.message}`)}\n`);
    process.exitCode = 1;
  }

  private line(text: string): void {
    this.io.write(`${text}\n`);
  }
}
