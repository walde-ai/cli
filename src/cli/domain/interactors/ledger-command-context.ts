import {
  WaldeLedgerError,
  type CredentialsProvider,
  type Result,
  type SiteLedgerFuture,
  type WaldeAdmin,
  type WaldeError,
  type WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { ILedgerPresenter } from '@/cli/domain/ports/presenters/i-ledger-presenter';
import { resolveStoreCommandContext } from './store-command-context';

/** The options every `walde ledger` command on a site takes. */
export interface LedgerCommandOptions {
  /** The ledger's name, the command's first argument. */
  name: string;
  book?: string;
  siteId?: string;
  target?: string;
}

/** Whether a refusal comes from a write (`post`, `reverse`) or a read: a write prints `Entry refused: <reason>: <message>`. */
export type LedgerCommandMode = 'read' | 'write';

/** The site a command resolved and the admin client that reached it. */
export interface LedgerCommandSite {
  readonly siteId: string;
  readonly walde: WaldeAdmin;
}

/**
 * The shared flow of the `walde ledger` commands that reach a ledger:
 * resolve the site the way the store and account commands do, run one
 * operation on the ledger, and turn a refusal into the messages of the
 * spec's failure table. An unknown ledger lists the site's ledgers.
 */
export abstract class LedgerCommand {
  constructor(
    protected readonly credentialsProvider: CredentialsProvider,
    protected readonly presenter: ILedgerPresenter,
    protected readonly workspaceConfigRepo: WorkspaceConfigRepo,
    protected readonly resolveTarget: ResolveTarget,
    protected readonly configLoader: ILoadConfig,
  ) {}

  protected requireBook(command: string, options: LedgerCommandOptions): string {
    if (options.book === undefined || options.book === '') {
      throw new UserError(`walde ledger ${command} needs --book <book>.`);
    }
    return options.book;
  }

  protected async resolveSite(options: { siteId?: string; target?: string }): Promise<LedgerCommandSite> {
    return await resolveStoreCommandContext({
      credentialsProvider: this.credentialsProvider,
      workspaceConfigRepo: this.workspaceConfigRepo,
      resolveTarget: this.resolveTarget,
      configLoader: this.configLoader,
      siteId: options.siteId,
      target: options.target,
    });
  }

  /**
   * Run one operation on the ledger `options.name`; on success hand the
   * value and the resolved site to `onSuccess`, on failure print it.
   */
  protected async run<T>(
    options: LedgerCommandOptions,
    mode: LedgerCommandMode,
    operation: (ledger: SiteLedgerFuture) => Promise<Result<T, WaldeError>>,
    onSuccess: (value: T, site: LedgerCommandSite) => void | Promise<void>,
  ): Promise<void> {
    const site = await this.resolveSite(options);
    const ledger = site.walde.site({ id: site.siteId }).ledger({ name: options.name });
    const result = await operation(ledger);
    if (result.isErr()) {
      await this.presentFailure(result.unwrapErr(), options, mode, site);
      return;
    }
    await onSuccess(result.unwrap(), site);
  }

  private async presentFailure(error: WaldeError, options: LedgerCommandOptions, mode: LedgerCommandMode, site: LedgerCommandSite): Promise<void> {
    if (!(error instanceof WaldeLedgerError)) {
      this.presenter.presentError(error.message);
      return;
    }
    switch (error.reason) {
      case 'not-found': {
        const listed = await site.walde.site({ id: site.siteId }).ledgers().list().resolve();
        const ledgers = listed.isOk() ? listed.unwrap().map((ledger): string => ledger.name) : [];
        this.presenter.presentLedgerNotFound({ ledger: options.name, ledgers });
        return;
      }
      case 'book-not-found':
        this.presenter.presentBookNotFound({ ledger: options.name, book: options.book ?? '' });
        return;
      case 'unknown-account':
        if (mode === 'read') {
          this.presenter.presentFailure(error.message);
          return;
        }
        this.presenter.presentEntryRefused({ reason: error.reason, message: error.message });
        return;
      case 'contention':
      case 'snapshot-unavailable':
      case 'invalid-request':
        this.presenter.presentError(`${error.reason}: ${error.message}`);
        return;
      default:
        if (mode === 'write') {
          this.presenter.presentEntryRefused({ reason: error.reason, message: error.message });
          return;
        }
        this.presenter.presentError(`${error.reason}: ${error.message}`);
    }
  }
}

/** The command line of a listing's next page, without `--cursor`. */
export function pageCommand(parts: readonly (string | undefined | false)[]): string {
  return ['walde', 'ledger', ...parts.filter((part): part is string => typeof part === 'string' && part !== '')].join(' ');
}
