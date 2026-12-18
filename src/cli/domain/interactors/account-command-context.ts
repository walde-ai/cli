import { readFileSync } from 'fs';

import {
  WaldeChartError,
  type CredentialsProvider,
  type Result,
  type SiteChartBookFuture,
  type WaldeAdmin,
  type WaldeError,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IChartPresenter } from '@/cli/domain/ports/presenters/i-chart-presenter';
import { resolveStoreCommandContext } from './store-command-context';

/** The options every `walde account` command takes. */
export interface AccountCommandOptions {
  chart?: string;
  book?: string;
  siteId?: string;
  target?: string;
}

/** The target of one account command, for its messages. */
export interface AccountTarget {
  readonly chart: string;
  readonly book: string;
  readonly code?: string;
}

/**
 * Read a JSON object from a file: the account of `walde account create`, the
 * properties of `set-properties`, or the merge patch of `patch-properties`.
 * A missing file, invalid JSON, or another value than an object is a
 * `UserError` naming the file.
 */
export function readJsonObjectFile(filePath: string, what: string): Record<string, unknown> {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf-8');
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new UserError(`Could not read the ${what} file '${filePath}': ${detail}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new UserError(`The ${what} file '${filePath}' does not contain valid JSON: ${detail}`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new UserError(`The ${what} file '${filePath}' must contain a JSON object.`);
  }
  return parsed as Record<string, unknown>;
}

/**
 * The shared flow of the `walde account` commands: check that `--chart` and
 * `--book` are given, resolve the site the way the store commands do, run
 * one operation on the book, and turn a refusal into the messages of the
 * spec's failure table. An unknown chart lists the site's charts.
 */
export abstract class AccountCommand {
  constructor(
    protected readonly credentialsProvider: CredentialsProvider,
    protected readonly presenter: IChartPresenter,
    protected readonly workspaceConfigRepo: WorkspaceConfigRepo,
    protected readonly resolveTarget: ResolveTarget,
    protected readonly configLoader: ILoadConfig,
  ) {}

  protected requireTarget(command: string, options: AccountCommandOptions): { chart: string; book: string } {
    if (options.chart === undefined || options.chart === '' || options.book === undefined || options.book === '') {
      throw new UserError(`walde account ${command} needs --chart <chart> and --book <book>.`);
    }
    return { chart: options.chart, book: options.book };
  }

  protected async run<T>(
    target: AccountTarget,
    options: AccountCommandOptions,
    operation: (book: SiteChartBookFuture) => Promise<Result<T, WaldeError>>,
    onSuccess: (value: T) => void,
  ): Promise<void> {
    const { siteId, walde } = await resolveStoreCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });
    const book = walde.site({ id: siteId }).chart({ name: target.chart }).book({ id: target.book });
    const result = await operation(book);
    if (result.isErr()) {
      await this.presentFailure(result.unwrapErr(), target, walde, siteId);
      return;
    }
    onSuccess(result.unwrap());
  }

  private async presentFailure(error: WaldeError, target: AccountTarget, walde: WaldeAdmin, siteId: string): Promise<void> {
    if (!(error instanceof WaldeChartError)) {
      this.presenter.presentError(error.message);
      return;
    }
    switch (error.reason) {
      case 'not-found': {
        const listed = await walde.site({ id: siteId }).charts().list().resolve();
        const charts = listed.isOk() ? listed.unwrap().map((chart): string => chart.name) : [];
        this.presenter.presentChartNotFound({ chart: target.chart, charts });
        return;
      }
      case 'account-not-found':
        this.presenter.presentAccountNotFound({ chart: target.chart, book: target.book, code: target.code ?? '' });
        return;
      case 'account-conflict': {
        const fields = Array.isArray(error.details?.fields) ? (error.details?.fields as string[]) : [];
        this.presenter.presentAccountConflict({ code: target.code ?? '', fields });
        return;
      }
      case 'properties-too-large':
      case 'properties-schema-mismatch':
        this.presenter.presentPropertiesRefused({ reason: error.reason, message: error.message });
        return;
      default:
        this.presenter.presentError(error.message);
    }
  }
}

/** How a success line names the account's place: `in book acme-srl of chart italian-gaap`. */
export function describeBook(target: AccountTarget): string {
  return `in book ${target.book} of chart ${target.chart}`;
}
