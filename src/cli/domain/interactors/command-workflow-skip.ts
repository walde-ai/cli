import { answerOf } from '@/cli/domain/interactors/case/case-command';

import { onLocalCase, type LocalWorkflowCommandDependencies, type LocalWorkflowCommandOptions } from './local-workflow-command';

export interface CommandWorkflowSkipOptions extends LocalWorkflowCommandOptions {
  /** Whether a step that waits for somebody may reach its time limit. */
  readonly timeout: boolean;
}

/** `walde workflow skip <case>`: moves the clock of a local case to the end of its wait. */
export class CommandWorkflowSkip {
  constructor(private readonly dependencies: LocalWorkflowCommandDependencies) {}

  async execute({ timeout, ...options }: CommandWorkflowSkipOptions): Promise<void> {
    await onLocalCase(this.dependencies, options, async ({ params, name }, workflows) => {
      const { skippedTo, step } = await answerOf(workflows.skip({ case: params, timeout }));
      this.dependencies.presenter.presentSkipped({ name, skippedTo, step });
    });
  }
}
