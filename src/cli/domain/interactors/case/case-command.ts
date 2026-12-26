import type { CaseOperationFuture, SiteCaseFuture } from '@walde.ai/sdk';

import { caseFailureOf } from '@/cli/domain/entities/case/case-failure';
import { parseCaseArgument } from '@/cli/domain/entities/case/parse-case-argument';
import type { CaseTarget, CaseTargetOptions, ICaseTargetResolver } from '@/cli/domain/ports/out/case-target';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

/** The options of every command about one case. */
export interface OneCaseOptions extends CaseTargetOptions {
  /** The first argument: the number of the case, or its id. */
  readonly case: string;
}

/** The case of a command. Nothing has asked the platform for it yet. */
export interface OpenedCase {
  /** `#1042`, or the id as it was given. */
  readonly name: string;
  readonly chain: SiteCaseFuture;
  readonly target: CaseTarget;
}

export interface CaseCommandDependencies<TTarget extends CaseTarget = CaseTarget> {
  readonly targets: ICaseTargetResolver<TTarget>;
  readonly presenter: Pick<ICasePresenter, 'presentFailure'>;
}

/**
 * What the `walde case` commands share: finding the site and the case, and
 * telling a refusal of the platform in the words of a command. Any other
 * failure is thrown on, and prints as for every command.
 */
export class CaseCommand<TTarget extends CaseTarget = CaseTarget> {
  constructor(private readonly dependencies: CaseCommandDependencies<TTarget>) {}

  /** Runs the work on all cases of the site. */
  async onSite(options: CaseTargetOptions, work: (target: TTarget) => Promise<void>): Promise<void> {
    const target = await this.dependencies.targets.resolve(options);
    await this.reportRefusals({ name: null, siteId: target.siteId }, () => work(target));
  }

  /** Runs the work on one case. An argument that names none is refused before the site is looked for. */
  async onCase(options: OneCaseOptions, work: (opened: OpenedCase) => Promise<void>): Promise<void> {
    const { params, name } = parseCaseArgument(options.case);
    const target = await this.dependencies.targets.resolve(options);
    await this.reportRefusals({ name, siteId: target.siteId }, () => work({ name, chain: target.case(params), target }));
  }

  private async reportRefusals(command: { readonly name: string | null; readonly siteId: string | null }, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      const failure = caseFailureOf(error, command);
      if (failure === null) {
        throw error;
      }
      this.dependencies.presenter.presentFailure(failure);
    }
  }
}

/** The answer of a chain. A failure is thrown, for the command to report. */
export async function answerOf<T>(chain: CaseOperationFuture<T>): Promise<T> {
  const result = await chain.resolve();
  if (result.isErr()) {
    throw result.unwrapErr();
  }
  return result.unwrap();
}
