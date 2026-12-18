import * as path from 'path';

import { FileWorkspaceConfigRepo, MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ILedgerPresenter } from '@/cli/domain/ports/presenters/i-ledger-presenter';

export interface CommandLedgerCreateOptions {
  /** The ledger's name, which is its file's name: `books`. */
  name: string;
  /** The chart the ledger posts against: `italian-gaap`. */
  chart?: string;
  /** Optional explicit project root; defaults to the nearest workspace root. */
  targetPath?: string;
}

/**
 * `walde ledger create <name> --chart <chart>`: scaffolds
 * `dev/cloud/src/ledgers/<name>.ts` through
 * `MakeWaldeWorkspace().ledger({ name, chart, path }).scaffold()`, which
 * owns every file rule. The ledger reaches the platform on the next push.
 */
export class CommandLedgerCreate {
  constructor(private readonly presenter: ILedgerPresenter) {}

  async execute(options: CommandLedgerCreateOptions): Promise<void> {
    if (options.chart === undefined || options.chart === '') {
      throw new UserError('walde ledger create needs --chart <chart>: the chart of accounts the ledger posts against.');
    }
    const targetPath = await this.resolveTargetPath(options.targetPath);
    const result = await MakeWaldeWorkspace().ledger({ name: options.name, chart: options.chart, path: targetPath }).scaffold().resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    this.presenter.presentLedgerCreated({ name: options.name, chart: options.chart, relativePath: `dev/cloud/src/ledgers/${options.name}.ts` });
  }

  private async resolveTargetPath(explicitPath?: string): Promise<string> {
    if (explicitPath) {
      return path.resolve(explicitPath);
    }
    const found = await new FileWorkspaceConfigRepo().findWorkspaceWithRoot();
    if (!found) {
      throw new UserError(
        'No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.',
      );
    }
    return found.rootPath;
  }
}
