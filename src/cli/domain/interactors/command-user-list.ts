import { MakeWaldeWorkspace, type SiteUserSummary } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import {
  ResolveUserPoolTarget,
  type ResolveUserPoolTargetInput,
} from '@/cli/domain/interactors/resolve-user-pool-target';
import type { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';

export type CommandUserListOptions = ResolveUserPoolTargetInput;

export class CommandUserList {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserListOptions): Promise<void> {
    const target = await this.resolveUserPoolTarget.execute(options);
    const allUsers: SiteUserSummary[] = [];
    let cursor = '';

    while (true) {
      if (target.mode === 'local') {
        const result = await this.makeWorkspace()
          .localUserPool({ path: target.workspaceRoot, name: target.poolName })
          .users()
          .cursor(cursor)
          .resolve();
        if (result.isErr()) {
          throw new UserError(result.unwrapErr().message);
        }
        const page = result.unwrap();
        allUsers.push(...page.items);
        if (page.nextCursor === '') {
          break;
        }
        cursor = page.nextCursor;
      } else {
        const result = await target.walde
          .site({ id: target.siteId })
          .userPool({ name: target.poolName })
          .users()
          .cursor(cursor)
          .resolve();
        if (result.isErr()) {
          throw new UserError(result.unwrapErr());
        }
        const page = result.unwrap();
        allUsers.push(...page.items);
        if (page.nextCursor === '') {
          break;
        }
        cursor = page.nextCursor;
      }
    }

    this.presenter.presentUserList({ pool: target.poolName, users: allUsers });
  }
}
