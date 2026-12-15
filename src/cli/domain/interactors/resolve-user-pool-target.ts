import * as path from 'path';

import {
  CredentialsProvider,
  FileWorkspaceConfigRepo,
  MakeWaldeAdmin,
  MakeWaldeWorkspace,
  ProjectWorkspaceConfig,
  SiteUserPool,
  WaldeAdmin,
  WorkspaceConfigRepo,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';

export interface ResolveUserPoolTargetInput {
  readonly siteId?: string;
  readonly target?: string;
  readonly local: boolean;
  readonly pool?: string;
  readonly targetPath?: string;
}

export type ResolvedUserPoolTarget =
  | {
      readonly mode: 'local';
      readonly workspaceRoot: string;
      readonly poolName: string;
    }
  | {
      readonly mode: 'deployed';
      readonly siteId: string;
      readonly poolName: string;
      readonly walde: WaldeAdmin;
    };

export interface IResolveUserPoolTargetDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly workspaceConfigRepo: WorkspaceConfigRepo;
  readonly resolveTarget: ResolveTarget;
  readonly configLoader: ILoadConfig;
  readonly listLocalPools?: (workspaceRoot: string) => Promise<readonly SiteUserPool[]>;
  readonly findWorkspaceRoot?: () => Promise<string | null>;
  readonly createAdminClient?: (params: {
    readonly credentialsProvider: CredentialsProvider;
    readonly endpoint: string;
    readonly clientId: string;
    readonly region: string;
    readonly s3ClientFactory: unknown;
  }) => WaldeAdmin;
}

function pickDefaultPool(pools: readonly SiteUserPool[], mode: 'local' | 'deployed'): string {
  if (pools.length === 0) {
    if (mode === 'local') {
      throw new UserError(
        'No user pools found in this workspace. Create one with `walde user-pool create`, then push it with `walde push`.',
      );
    }
    throw new UserError(
      'This site has no applied user pools. Create one with `walde user-pool create`, then deploy it with `walde push`.',
    );
  }
  const defaultPool = pools.find((pool) => pool.default);
  if (defaultPool !== undefined) {
    return defaultPool.name;
  }
  if (pools.length === 1) {
    return pools[0].name;
  }
  throw new UserError(
    `Multiple user pools exist (${pools.map((p) => p.name).join(', ')}) and none is marked default. Specify --pool <name>.`,
  );
}

/**
 * Resolves the target (`--local` workspace root OR deployed `--site-id` /
 * `--target` / default `prod`) and the pool name (`--pool` or the site's /
 * workspace's default pool) for every `walde user` subcommand.
 */
export class ResolveUserPoolTarget {
  constructor(private readonly deps: IResolveUserPoolTargetDependencies) {}

  async execute(input: ResolveUserPoolTargetInput): Promise<ResolvedUserPoolTarget> {
    if (input.local && (input.target !== undefined || input.siteId !== undefined)) {
      throw new UserError('Cannot combine --local with --target or --site-id.');
    }

    if (input.local) {
      const workspaceRoot = await this.resolveWorkspaceRoot(input.targetPath);
      const poolName = input.pool ?? (await this.resolveDefaultLocalPool(workspaceRoot));
      return {
        mode: 'local',
        workspaceRoot,
        poolName,
      };
    }

    let workspaceConfig: ProjectWorkspaceConfig | undefined;
    if (!input.siteId) {
      const found = await this.deps.workspaceConfigRepo.findWorkspace();
      if (!found) {
        throw new UserError(
          'No workspace detected and no --site-id provided. Either run from a workspace directory or specify --site-id option.',
        );
      }
      workspaceConfig = found;
    }

    const { siteId } = await this.deps.resolveTarget.execute({
      siteIdOption: input.siteId,
      targetOption: input.target,
      workspaceConfig,
    });

    const config = await this.deps.configLoader.execute();
    const walde = this.deps.createAdminClient
      ? this.deps.createAdminClient({
          credentialsProvider: this.deps.credentialsProvider,
          endpoint: config.settings.endpoint,
          clientId: config.settings.clientId,
          region: config.settings.region,
          s3ClientFactory: config.s3ClientFactory,
        })
      : MakeWaldeAdmin({
          credentialsProvider: this.deps.credentialsProvider,
          endpoint: config.settings.endpoint,
          clientId: config.settings.clientId,
          region: config.settings.region,
          s3ClientFactory: config.s3ClientFactory,
        });

    const poolName = input.pool ?? (await this.resolveDefaultDeployedPool(walde, siteId));
    return {
      mode: 'deployed',
      siteId,
      poolName,
      walde,
    };
  }

  private async resolveWorkspaceRoot(explicitPath?: string): Promise<string> {
    if (explicitPath !== undefined && explicitPath.trim().length > 0) {
      return path.resolve(explicitPath);
    }
    if (this.deps.findWorkspaceRoot !== undefined) {
      const found = await this.deps.findWorkspaceRoot();
      if (found === null) {
        throw new UserError(
          'No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.',
        );
      }
      return found;
    }
    const repo = new FileWorkspaceConfigRepo();
    const found = await repo.findWorkspaceWithRoot();
    if (!found) {
      throw new UserError(
        'No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.',
      );
    }
    return found.rootPath;
  }

  private async resolveDefaultLocalPool(workspaceRoot: string): Promise<string> {
    if (this.deps.listLocalPools !== undefined) {
      const pools = await this.deps.listLocalPools(workspaceRoot);
      return pickDefaultPool(pools, 'local');
    }
    const listed = await MakeWaldeWorkspace().userPools({ path: workspaceRoot }).list().resolve();
    if (listed.isErr()) {
      throw new UserError(listed.unwrapErr().message);
    }
    return pickDefaultPool(listed.unwrap(), 'local');
  }

  private async resolveDefaultDeployedPool(walde: WaldeAdmin, siteId: string): Promise<string> {
    const listed = await walde.site({ id: siteId }).userPools().resolve();
    if (listed.isErr()) {
      throw new UserError(listed.unwrapErr().message);
    }
    return pickDefaultPool(listed.unwrap(), 'deployed');
  }
}
