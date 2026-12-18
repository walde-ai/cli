import Table from 'cli-table3';

import type { WaldeAccount, WaldeChartSummary } from '@walde.ai/sdk';

import type { IChartPresenter } from '@/cli/domain/ports/presenters/i-chart-presenter';
import { CliTheme } from './cli-theme';

const BORDERLESS_TABLE_CHARS = {
  top: '',
  'top-mid': '',
  'top-left': '',
  'top-right': '',
  bottom: '',
  'bottom-mid': '',
  'bottom-left': '',
  'bottom-right': '',
  left: '',
  'left-mid': '',
  mid: '',
  'mid-mid': '',
  right: '',
  'right-mid': '',
  middle: ' ',
};

/** A table without borders, its head in the accent colour: the style of the store, chart and ledger commands. */
export function borderlessTable(head: readonly string[]): Table.Table {
  return new Table({
    head: head.map((column): string => CliTheme.accent(column)),
    style: { head: [], border: [], 'padding-left': 0, 'padding-right': 2 },
    chars: BORDERLESS_TABLE_CHARS,
  });
}

/** The output of `walde chart` and `walde account`, in the style of the store commands. */
export class ChartPresenterV1 implements IChartPresenter {
  public presentChartCreated(input: { name: string; relativePath: string }): void {
    console.log(CliTheme.accent(`Created ${input.relativePath} (chart "${input.name}").`));
  }

  public presentCharts(charts: readonly WaldeChartSummary[]): void {
    if (charts.length === 0) {
      console.log(CliTheme.soft('No charts of accounts on this site.'));
      return;
    }
    const table = borderlessTable(['NAME', 'LEDGERS', 'PROTECTED']);
    for (const chart of charts) {
      const ledgers = chart.ledgers ?? [];
      table.push([
        CliTheme.body(chart.name),
        CliTheme.body(ledgers.length === 0 ? '-' : ledgers.join(', ')),
        CliTheme.body(chart.terminationProtection ? 'yes' : 'no'),
      ]);
    }
    console.log(table.toString());
  }

  public presentAccounts(input: { accounts: readonly WaldeAccount[]; nextCursor: string; chart: string; book: string; limit?: number }): void {
    if (input.accounts.length === 0 && input.nextCursor === '') {
      console.log(CliTheme.soft(`No accounts in book ${input.book} of chart ${input.chart}.`));
      return;
    }
    const table = borderlessTable(['CODE', 'NAME', 'TYPE', 'NORMAL', 'CURRENCY', 'STATUS']);
    for (const account of input.accounts) {
      table.push([
        account.code,
        account.name,
        account.type,
        account.normalBalance,
        account.currency,
        account.status,
      ].map((cell): string => CliTheme.body(cell)));
    }
    console.log(table.toString());
    if (input.nextCursor !== '') {
      const parts = ['walde', 'account', 'list', '--chart', input.chart, '--book', input.book];
      if (input.limit !== undefined) {
        parts.push('--limit', String(input.limit));
      }
      parts.push('--cursor', input.nextCursor);
      console.log('');
      console.log(CliTheme.soft(`More accounts: ${parts.join(' ')}`));
    }
  }

  public presentAccount(account: WaldeAccount): void {
    console.log(JSON.stringify(account, null, 2));
  }

  public presentDone(message: string): void {
    console.log(CliTheme.accent(message));
  }

  public presentChartNotFound(input: { chart: string; charts: readonly string[] }): void {
    const known = input.charts.length === 0 ? 'none' : input.charts.join(', ');
    this.fail(`No chart "${input.chart}" on this site. Charts: ${known}.`);
  }

  public presentAccountNotFound(input: { chart: string; book: string; code: string }): void {
    this.fail(`No account "${input.code}" in book "${input.book}" of chart "${input.chart}".`);
  }

  public presentAccountConflict(input: { code: string; fields: readonly string[] }): void {
    this.fail(`Account ${input.code} exists with another type, normalBalance, or currency: ${input.fields.join(', ')}.`);
  }

  public presentPropertiesRefused(input: { reason: string; message: string }): void {
    this.fail(`Properties refused: ${input.reason}: ${input.message}`);
  }

  public presentError(message: string): void {
    this.fail(`✗ Error: ${message}`);
  }

  private fail(message: string): void {
    console.error(CliTheme.error(message));
    process.exitCode = 1;
  }
}
