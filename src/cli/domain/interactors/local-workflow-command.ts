import { caseFailureOf } from '@/cli/domain/entities/case/case-failure';
import { parseCaseArgument, type CaseArgument } from '@/cli/domain/entities/case/parse-case-argument';
import type { ResolveLocalCaseTarget } from '@/cli/domain/interactors/case/resolve-local-case-target';
import type { LocalCaseTarget } from '@/cli/domain/ports/out/case-target';
import type { IWorkflowPresenter } from '@/cli/domain/ports/presenters/i-workflow-presenter';

export interface LocalWorkflowCommandDependencies {
  readonly targets: Pick<ResolveLocalCaseTarget, 'resolve'>;
  readonly presenter: Pick<IWorkflowPresenter, 'presentSkipped' | 'presentAnswered' | 'presentError'>;
}

export interface LocalWorkflowCommandOptions {
  /** The first argument: the number of the case, or its id. */
  readonly case: string;
  readonly targetPath?: string;
  readonly port?: number;
}

/** Finds a case of `walde dev` and runs the work on it. A refusal is presented, and any other failure is thrown on. */
export async function onLocalCase(
  { targets, presenter }: LocalWorkflowCommandDependencies,
  { case: named, ...options }: LocalWorkflowCommandOptions,
  work: (found: CaseArgument, workflows: LocalCaseTarget['workflows']) => Promise<void>,
): Promise<void> {
  const found = parseCaseArgument(named);
  const { workflows } = await targets.resolve(options);
  try {
    await work(found, workflows);
  } catch (error) {
    const failure = caseFailureOf(error, { name: found.name, siteId: null });
    if (failure === null) {
      throw error;
    }
    presenter.presentError(failure.message);
  }
}
