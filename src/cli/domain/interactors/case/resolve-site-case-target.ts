import type { CredentialsProvider, WorkspaceConfigRepo } from '@walde.ai/sdk';

import type { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { resolveStoreCommandContext } from '@/cli/domain/interactors/store-command-context';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { CaseTargetOptions, ICaseTargetResolver, SiteCaseTarget } from '@/cli/domain/ports/out/case-target';

export interface ResolveSiteCaseTargetDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly workspaceConfigRepo: WorkspaceConfigRepo;
  readonly resolveTarget: ResolveTarget;
  readonly configLoader: ILoadConfig;
}

/** The cases of a deployed site, from `--site-id` or the workspace and `--target`, as every command on a site finds it. */
export class ResolveSiteCaseTarget implements ICaseTargetResolver<SiteCaseTarget> {
  constructor(private readonly dependencies: ResolveSiteCaseTargetDependencies) {}

  async resolve({ siteId: given, target }: CaseTargetOptions): Promise<SiteCaseTarget> {
    const { siteId, walde } = await resolveStoreCommandContext({ ...this.dependencies, siteId: given, target });
    const site = walde.site({ id: siteId });
    return {
      siteId,
      cases: () => site.cases(),
      case: (params) => site.case(params),
      versions: () => site.cloud().versions(),
    };
  }
}
