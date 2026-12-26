import { parseCommentKindOption } from '@/cli/domain/entities/case/case-options';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCaseCommentAddOptions extends OneCaseOptions {
  readonly text: string;
  readonly kind?: string;
}

/** `walde case comment add`: writes into the worklog of a case. */
export class CommandCaseCommentAdd {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ text, kind: option, ...options }: CommandCaseCommentAddOptions): Promise<void> {
    const kind = option === undefined ? 'note' : parseCommentKindOption(option);
    await this.command.onCase(options, async ({ chain, name }) => {
      await answerOf(chain.comment({ text, kind }));
      this.presenter.presentCommentAdded({ name, kind });
    });
  }
}
