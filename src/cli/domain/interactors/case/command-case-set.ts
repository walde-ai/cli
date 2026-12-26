import type { CaseDetailChange, SiteCaseFuture, WaldeCase } from '@walde.ai/sdk';

import { caseFailureOf } from '@/cli/domain/entities/case/case-failure';
import { parseNewStatus } from '@/cli/domain/entities/case/case-options';
import { parseTagOptions } from '@/cli/domain/entities/case/parse-tag-option';
import { UserError } from '@/cli/domain/exceptions';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';

import { answerOf, type CaseCommand, type OneCaseOptions } from './case-command';

export interface CommandCaseSetOptions extends OneCaseOptions {
  readonly title?: string;
  readonly category?: string;
  readonly tag: readonly string[];
  readonly status?: string;
  readonly reason?: string;
}

/**
 * `walde case set`: the status, and the title, category and tags. The
 * platform has an operation for each half, so one can be refused after the
 * other was made. The status goes first, because it is the one that is refused
 * in ordinary use, and then nothing has changed.
 */
export class CommandCaseSet {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute({ title, category, tag, status: newStatus, reason, ...options }: CommandCaseSetOptions): Promise<void> {
    const status = parseNewStatus({ status: newStatus, reason });
    const tags = parseTagOptions(tag);
    const changes: readonly CaseDetailChange[] = [
      ...(title === undefined ? [] : [{ kind: 'title', title } as const]),
      ...(category === undefined ? [] : [{ kind: 'category', category } as const]),
      ...tags.map(({ key, value }) => ({ kind: 'set-tag', key, value }) as const),
    ];
    if (status === null && changes.length === 0) {
      throw new UserError('walde case set needs at least one of --title, --category, --tag and --status.');
    }
    await this.command.onCase(options, async ({ chain, name, target }) => {
      const moved = status === null ? null : await answerOf(chain.setStatus(status));
      const edited = await this.edit({ chain, changes, named: { name, siteId: target.siteId }, moved });
      if (edited !== null) {
        this.presenter.presentCaseUpdated({
          found: edited,
          changed: { status: status !== null, title: title !== undefined, category: category !== undefined, tags: tags.map(({ key }) => key) },
        });
      }
    });
  }

  /** The case after all changes, or null when the edit was refused after the status had changed, which is said here. */
  private async edit({ chain, changes, named, moved }: {
    readonly chain: SiteCaseFuture;
    readonly changes: readonly CaseDetailChange[];
    readonly named: { readonly name: string; readonly siteId: string | null };
    /** The case after its status changed, or null when it was not to change. */
    readonly moved: WaldeCase | null;
  }): Promise<WaldeCase | null> {
    if (moved === null) {
      return answerOf(chain.edit(changes));
    }
    if (changes.length === 0) {
      return moved;
    }
    const edited = await chain.edit(changes).resolve();
    if (edited.isOk()) {
      return edited.unwrap();
    }
    const error = edited.unwrapErr();
    const failure = caseFailureOf(error, named);
    if (failure === null) {
      throw error;
    }
    this.presenter.presentFailure({ message: failure.message, hint: 'The status was changed. The title, category and tags were not.' });
    return null;
  }
}
