import type { WaldeAccount, WaldeChartSummary } from '@walde.ai/sdk';

/**
 * What `walde chart` and `walde account` print. Every `present...Failure`
 * or `...NotFound` method writes to standard error and sets exit code 1.
 */
export interface IChartPresenter {
  presentChartCreated(input: { name: string; relativePath: string }): void;
  presentCharts(charts: readonly WaldeChartSummary[]): void;
  presentAccounts(input: { accounts: readonly WaldeAccount[]; nextCursor: string; chart: string; book: string; limit?: number }): void;
  presentAccount(account: WaldeAccount): void;
  /** A line of success, printed as given: `Created account 6100 (Rent) in book acme-srl of chart italian-gaap.` */
  presentDone(message: string): void;
  presentChartNotFound(input: { chart: string; charts: readonly string[] }): void;
  presentAccountNotFound(input: { chart: string; book: string; code: string }): void;
  presentAccountConflict(input: { code: string; fields: readonly string[] }): void;
  presentPropertiesRefused(input: { reason: string; message: string }): void;
  presentError(message: string): void;
}
