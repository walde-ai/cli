import type { CustomerDeletionParams } from '@walde.ai/sdk';

import { CASES_PER_REQUEST } from '@/cli/domain/entities/case/case-command-limits';
import { hasActiveRun } from '@/cli/domain/entities/case/has-active-run';
import { parseCustomer, type CustomerOptions } from '@/cli/domain/entities/case/parse-customer-options';
import { UserError } from '@/cli/domain/exceptions';
import type { CaseTarget, CaseTargetOptions } from '@/cli/domain/ports/out/case-target';
import type { CustomerToDelete, ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';
import { shellCommand } from '@/cli/domain/utils/shell-command';

import { answerOf, type CaseCommand } from './case-command';

export interface CommandCaseDeleteCustomerOptions extends CustomerOptions, CaseTargetOptions {
  /** The id of a deletion that has started, to show how far it is. */
  readonly status?: string;
  /** Skips the question. */
  readonly confirm: boolean;
  /** The configuration stage the command was given, which the next command needs too. */
  readonly stage?: string;
}

/**
 * `walde case delete-customer`: deletes every case that one person has opened
 * on the site, or shows how far such a deletion is. It counts the cases
 * first, because a misspelled identifier must not look like a deletion.
 */
export class CommandCaseDeleteCustomer {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute(options: CommandCaseDeleteCustomerOptions): Promise<void> {
    const { identifier, user, status, confirm } = options;
    if (status === undefined) {
      const requester = parseCustomer({ identifier, user });
      await this.command.onSite(options, (target) => this.delete({ target, requester, options }));
      return;
    }
    if (identifier !== undefined || user !== undefined || confirm) {
      throw new UserError('--status shows a deletion that has started, so it takes no identifier, no --user and no --confirm.');
    }
    await this.command.onSite(options, async (target) => {
      this.presenter.presentCustomerDeletion(await answerOf(target.cases().customerDeletion({ id: status })));
    });
  }

  private async delete({ target, requester, options }: {
    readonly target: CaseTarget;
    readonly requester: CustomerDeletionParams['requester'];
    readonly options: CommandCaseDeleteCustomerOptions;
  }): Promise<void> {
    const customer = options.identifier ?? options.user ?? '';
    const { cases, activeRuns } = await this.count(target, requester);
    if (cases === 0) {
      this.presenter.presentNoCasesOfCustomer(customer);
      return;
    }
    if (!options.confirm && !(await this.presenter.requestDeleteCustomerConfirmation({ customer, cases, activeRuns }))) {
      this.presenter.presentCaseNotDeleted();
      return;
    }
    const { id } = await answerOf(target.cases().deleteCustomer({ requester }));
    this.presenter.presentCustomerDeletionStarted({ cases, statusCommand: statusCommandOf(id, options) });
  }

  /** Reads the list to its last page, because the platform does not count. */
  private async count(target: CaseTarget, requester: CustomerDeletionParams['requester']): Promise<Omit<CustomerToDelete, 'customer'>> {
    let [cases, activeRuns, cursor] = [0, 0, ''];
    do {
      const { items, nextCursor } = await answerOf(target.cases().list({ requester, limit: CASES_PER_REQUEST, cursor }));
      cases += items.length;
      activeRuns += items.filter(hasActiveRun).length;
      cursor = nextCursor;
    } while (cursor !== '');
    return { cases, activeRuns };
  }
}

/** The command that shows how far the deletion is, for the same site. */
function statusCommandOf(id: string, { siteId, target, stage }: CommandCaseDeleteCustomerOptions): string {
  const given = (name: string, value: string | undefined): readonly string[] => (value === undefined ? [] : [name, value]);
  return shellCommand(['walde', 'case', 'delete-customer', '--status', id, ...given('--site-id', siteId), ...given('--target', target), ...given('--stage', stage)]);
}
