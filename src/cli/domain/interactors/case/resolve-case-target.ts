import { UserError } from '@/cli/domain/exceptions';
import type { CaseTarget, CaseTargetOptions, ICaseTargetResolver, LocalCaseTarget } from '@/cli/domain/ports/out/case-target';

export interface ResolveCaseTargetDependencies {
  readonly site: ICaseTargetResolver;
  readonly local: { resolve(options: CaseTargetOptions): Promise<LocalCaseTarget> };
}

/** The cases of a deployed site or, with `--local`, those of `walde dev`. */
export class ResolveCaseTarget implements ICaseTargetResolver {
  constructor(private readonly dependencies: ResolveCaseTargetDependencies) {}

  async resolve(options: CaseTargetOptions): Promise<CaseTarget> {
    const { site, local } = this.dependencies;
    if (options.local === true) {
      return await local.resolve(options);
    }
    if (options.targetPath !== undefined || options.port !== undefined) {
      throw new UserError(`${options.targetPath === undefined ? '--port' : '--target-path'} needs --local.`);
    }
    return await site.resolve(options);
  }
}
