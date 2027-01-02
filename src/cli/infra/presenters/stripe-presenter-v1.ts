import type { StripeConnection, StripeConnectionProblem, StripeConnectionState, StripeStage } from '@walde.ai/sdk';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { IStripePresenter } from '@/cli/domain/ports/presenters/i-stripe-presenter';

import { CliTheme } from './cli-theme';

const STATE_WORDS: Readonly<Record<StripeConnectionState, string>> = {
  connecting: 'not connected yet',
  active: 'connected',
  'key-refused': 'key refused',
};

const PROBLEM_WORDS: Readonly<Record<StripeConnectionProblem, string>> = {
  'charges-disabled': 'can\'t take payments yet',
};

/** What an account's row says: its state, or what stops the payments of an active one. */
export function stripeConnectionWords({ state, problems }: Pick<StripeConnection, 'state' | 'problems'>): string {
  return state === 'active' && problems.length > 0 ? problems.map((problem) => PROBLEM_WORDS[problem]).join(', ') : STATE_WORDS[state];
}

/** The rows of `walde stripe status`, one for each stage, in aligned columns. */
export function stripeStatusRows(stages: readonly StripeStage[]): string[] {
  const rows = stages.map(({ stage, connection }) => (
    connection === null ? [stage, 'no account'] : [stage, connection.name, connection.mode, stripeConnectionWords(connection)]));
  const full = rows.filter((row) => row.length > 2);
  const widthOf = (column: number): number => Math.max(...(column === 0 ? rows : full).map((row) => row[column]!.length));
  return rows.map((row) => row.map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widthOf(column)))).join('   '));
}

/** The lines of `walde stripe`. An error goes to stderr as `Error: <sentence>` and sets exit code 1. */
export class StripePresenterV1 implements IStripePresenter {
  constructor(private readonly io: {
    readonly prompt: IPromptComponent;
    readonly write: (text: string) => void;
    readonly writeError: (text: string) => void;
  }) {}

  async promptSecretKey(): Promise<string> {
    return await this.io.prompt.password('Secret or restricted key:');
  }

  async promptPublishableKey(): Promise<string> {
    return await this.io.prompt.text('Publishable key:');
  }

  presentConnected({ name, mode }: StripeConnection): void {
    this.line(`${CliTheme.accent(name)} connected (${mode}).`);
  }

  async confirmLive(stage: string): Promise<boolean> {
    return await this.io.prompt.confirm(`${stage} will charge real cards. Continue?`, false, { skipFlag: '--yes' });
  }

  presentDeclined(): void {
    this.line(CliTheme.soft('Nothing changed.'));
  }

  presentUsed({ stage, connection: { name, mode } }: { readonly stage: string; readonly connection: StripeConnection }): void {
    this.line(`${CliTheme.accent(stage)} uses ${name} (${mode}).`);
  }

  presentReleased({ stage }: { readonly stage: string }): void {
    this.line(`${CliTheme.accent(stage)} uses no Stripe account.`);
  }

  presentStatus(projectName: string, stages: readonly StripeStage[]): void {
    this.line(CliTheme.soft(`Project: ${projectName}`));
    for (const row of stripeStatusRows(stages)) this.line(row);
  }

  presentStatusJson(stages: readonly StripeStage[]): void {
    this.line(JSON.stringify({ stages }));
  }

  presentError(error: Error): void {
    this.io.writeError(`${CliTheme.error(`Error: ${error.message}`)}\n`);
    process.exitCode = 1;
  }

  private line(text: string): void {
    this.io.write(`${text}\n`);
  }
}
