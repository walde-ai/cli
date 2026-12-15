import * as path from 'path';

import {
  CredentialsProvider,
  FileWorkspaceConfigRepo,
  MakeWaldeAdmin,
  MakeWaldeWorkspace,
  ProjectWorkspaceConfig,
  SiteUserPool,
  WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

export interface CommandUserPoolListOptions {
  readonly siteId?: string;
  readonly target?: string;
  readonly local: boolean;
  readonly targetPath?: string;
}

/**
 * Pure table renderer for `walde user-pool list`.
 */
export function formatUserPoolListOutput(
  siteLine: string,
  pools: readonly SiteUserPool[],
): string {
  const lines: string[] = [siteLine];
  if (pools.length === 0) {
    lines.push('  No user pools.');
    return lines.join('\n');
  }

  const headers = ['NAME', 'DEFAULT', 'SELF SIGN-UP', 'GROUPS', 'PROTECTION'];
  const rows = pools.map((pool) => [
    pool.name,
    pool.default ? 'yes' : 'no',
    pool.selfSignUp ? 'enabled' : 'disabled',
    pool.groups.length > 0 ? pool.groups.map((group) => group.name).join(', ') : '—',
    pool.terminationProtection ? 'enabled' : 'disabled',
  ]);

  const widths = headers.map((header, columnIndex) =>
    Math.max(header.length, ...rows.map((row) => row[columnIndex].length)),
  );

  const formatRow = (cells: readonly string[]): string =>
    `  ${cells
      .map((cell, index) => (index === cells.length - 1 ? cell : cell.padEnd(widths[index])))
      .join('  ')}`;

  lines.push(formatRow(headers));
  for (const row of rows) {
    lines.push(formatRow(row));
  }
  return lines.join('\n');
}

/**
 * Command interactor for `walde user-pool list [--target <stage> | --site-id <id> | --local]`.
 */
export class CommandUserPoolList {
  constructor(
    private readonly credentialsProvider: CredentialsProvider,
    private readonly workspaceConfigRepo: WorkspaceConfigRepo,
    private readonly resolveTarget: ResolveTarget,
    private readonly configLoader: ILoadConfig,
  ) {}

  async execute(options: CommandUserPoolListOptions): Promise<void> {
    if (options.local && (options.target !== undefined || options.siteId !== undefined)) {
      throw new UserError('Cannot combine --local with --target or --site-id.');
    }

    if (options.local) {
      const rootPath = await this.resolveLocalRoot(options.targetPath);
      const localResult = await MakeWaldeWorkspace().userPools({ path: rootPath }).list().resolve();
      if (localResult.isErr()) {
        throw new UserError(localResult.unwrapErr().message);
      }
      console.log(formatUserPoolListOutput('Site: local (dev/cloud/src/user-pools)', localResult.unwrap()));
      return;
    }

    let workspaceConfig: ProjectWorkspaceConfig | undefined;
    if (!options.siteId) {
      const found = await this.workspaceConfigRepo.findWorkspace();
      if (!found) {
        throw new UserError(
          'No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.',
        );
      }
      workspaceConfig = found;
    }

    const { siteId } = await this.resolveTarget.execute({
      siteIdOption: options.siteId,
      targetOption: options.target,
      workspaceConfig,
    });

    const config = await this.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.credentialsProvider,
      endpoint: config.settings.endpoint,
      clientId: config.settings.clientId,
      region: config.settings.region,
      s3ClientFactory: config.s3ClientFactory,
    });

    const siteResult = await walde.site({ id: siteId }).get().resolve();
    if (siteResult.isErr()) {
      throw new UserError(siteResult.unwrapErr());
    }
    const site = siteResult.unwrap();

    const poolsResult = await walde.site({ id: siteId }).userPools().resolve();
    if (poolsResult.isErr()) {
      throw new UserError(poolsResult.unwrapErr().message);
    }

    const stageLabel = options.siteId ? siteId : (options.target ?? 'prod');
    console.log(formatUserPoolListOutput(`Site: ${site.name} (${stageLabel})`, poolsResult.unwrap()));
  }

  private async resolveLocalRoot(explicitPath?: string): Promise<string> {
    if (explicitPath) {
      return path.resolve(explicitPath);
    }
    const repo = new FileWorkspaceConfigRepo();
    const found = await repo.findWorkspaceWithRoot();
    if (!found) {
      throw new UserError(
        'No walde.json found in current directory or any parent directory. ' +
          'Run `walde init` first or pass --target-path.',
      );
    }
    return found.rootPath;
  }
}
