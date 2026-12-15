import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import {
  ResolveUserPoolTarget,
  type ResolveUserPoolTargetInput,
} from '@/cli/domain/interactors/resolve-user-pool-target';
import {
  parseUserIdentityFlags,
  type UserIdentityFlagInput,
} from '@/cli/domain/interactors/user-identity-options';
import type { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';

export interface CommandUserDeleteOptions
  extends ResolveUserPoolTargetInput,
    UserIdentityFlagInput {
  readonly confirm: boolean;
}

export class CommandUserDelete {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserDeleteOptions): Promise<void> {
    const { identity, label } = parseUserIdentityFlags(options);
    const target = await this.resolveUserPoolTarget.execute(options);

    if (!options.confirm) {
      const confirmed = await this.presenter.confirmDelete({
        user: label,
        pool: target.poolName,
      });
      if (!confirmed) {
        this.presenter.presentDeleteCancelled();
        return;
      }
    }

    if (target.mode === 'local') {
      const result = await this.makeWorkspace()
        .localUserPool({ path: target.workspaceRoot, name: target.poolName })
        .user(identity)
        .delete()
        .resolve();
      if (result.isErr()) {
        throw new UserError(result.unwrapErr().message);
      }
    } else {
      const result = await target.walde
        .site({ id: target.siteId })
        .userPool({ name: target.poolName })
        .user(identity)
        .delete()
        .resolve();
      if (result.isErr()) {
        throw new UserError(result.unwrapErr());
      }
    }

    this.presenter.presentUserDeleted({ user: label, pool: target.poolName });
  }
}
