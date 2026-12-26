import type { CaseListParams, CaseUser, WaldeCase } from '@walde.ai/sdk';

import { CASE_LIST_DEFAULT_LIMIT, CASE_LIST_MAX_REQUESTS } from '@/cli/domain/entities/case/case-command-limits';
import { parseCaseLimitOption, parseStatusFilter } from '@/cli/domain/entities/case/case-options';
import { parseAssigneeOption } from '@/cli/domain/entities/case/parse-assignee-option';
import { parseTagOptions } from '@/cli/domain/entities/case/parse-tag-option';
import type { CaseTarget, CaseTargetOptions } from '@/cli/domain/ports/out/case-target';
import type { ICasePresenter } from '@/cli/domain/ports/presenters/i-case-presenter';
import { shellCommand } from '@/cli/domain/utils/shell-command';

import { answerOf, type CaseCommand } from './case-command';
import { CaseUserNames } from './case-user-names';

export interface CommandCaseListOptions extends CaseTargetOptions {
  readonly status: readonly string[];
  readonly category?: string;
  readonly tag: readonly string[];
  readonly workflow?: string;
  readonly assignee?: string;
  readonly limit?: string;
  readonly cursor?: string;
  /** The configuration stage the command was given, which the next command needs too. */
  readonly stage?: string;
  readonly json: boolean;
}

type CaseFilters = Omit<CaseListParams, 'limit' | 'cursor'>;

interface FoundCases {
  readonly items: readonly WaldeCase[];
  /** Empty when the search is complete. */
  readonly nextCursor: string;
}

/** `walde case list`: the cases that match every filter, the latest change first. */
export class CommandCaseList {
  constructor(private readonly command: CaseCommand, private readonly presenter: ICasePresenter) {}

  async execute(options: CommandCaseListOptions): Promise<void> {
    const filters = filtersOf(options);
    const limit = options.limit === undefined ? CASE_LIST_DEFAULT_LIMIT : parseCaseLimitOption(options.limit);
    await this.command.onSite(options, async (target) => {
      const { items, nextCursor } = await this.find({ target, filters, limit, cursor: options.cursor ?? '' });
      if (options.json) {
        this.presenter.presentJson({ items, nextCursor });
        return;
      }
      this.presenter.presentCases({
        cases: items,
        filtered: Object.keys(filters).length > 0,
        nextCommand: nextCursor === '' ? null : commandAfter(options, nextCursor),
        nameOf: await new CaseUserNames(target.cases()).of(items.flatMap(assignedUser)),
      });
    });
  }

  /** The platform can answer a short or an empty page and still have more, so this asks on until the list is full. */
  private async find({ target, filters, limit, cursor }: {
    readonly target: CaseTarget;
    readonly filters: CaseFilters;
    readonly limit: number;
    readonly cursor: string;
  }): Promise<FoundCases> {
    const items: WaldeCase[] = [];
    let nextCursor = cursor;
    for (let request = 0; request < CASE_LIST_MAX_REQUESTS; request += 1) {
      const page = await answerOf(target.cases().list({ ...filters, limit: limit - items.length, cursor: nextCursor }));
      items.push(...page.items);
      nextCursor = page.nextCursor;
      if (nextCursor === '' || items.length >= limit) {
        break;
      }
    }
    return { items, nextCursor };
  }
}

function filtersOf({ status, category, tag, workflow, assignee }: CommandCaseListOptions): CaseFilters {
  const statuses = status.map(parseStatusFilter);
  const tags = parseTagOptions(tag);
  return {
    ...(statuses.length === 0 ? {} : { status: statuses }),
    ...(category === undefined ? {} : { category }),
    ...(tags.length === 0 ? {} : { tags: Object.fromEntries(tags.map(({ key, value }) => [key, value])) }),
    ...(workflow === undefined ? {} : { workflow }),
    ...(assignee === undefined ? {} : { assignee: parseAssigneeOption(assignee) }),
  };
}

function assignedUser({ assignee }: WaldeCase): readonly CaseUser[] {
  return assignee.kind === 'user' ? [assignee.user] : [];
}

/** The same command for the cases after the cursor. */
function commandAfter(options: CommandCaseListOptions, cursor: string): string {
  const { status, category, tag, workflow, assignee, limit, siteId, target, stage, local, targetPath, port } = options;
  const given = (name: string, value: string | undefined): readonly string[] => (value === undefined ? [] : [name, value]);
  return shellCommand([
    'walde', 'case', 'list',
    ...status.flatMap((value) => given('--status', value)),
    ...given('--category', category),
    ...tag.flatMap((value) => given('--tag', value)),
    ...given('--workflow', workflow),
    ...given('--assignee', assignee),
    ...given('--limit', limit),
    ...given('--site-id', siteId),
    ...given('--target', target),
    ...(local === true ? ['--local'] : []),
    ...given('--target-path', targetPath),
    ...given('--port', port?.toString()),
    ...given('--stage', stage),
    '--cursor', cursor,
  ]);
}
