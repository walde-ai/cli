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

export interface CommandUserEnableOptions
  extends ResolveUserPoolTargetInput,
    UserIdentityFlagInput {}

export class CommandUserEnable {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserEnableOptions): Promise<void> {
    const { identity, label } = parseUserIdentityFlags(options);
    const target = await this.resolveUserPoolTarget.execute(options);

    if (target.mode === 'local') {
      const result = await this.makeWorkspace()
        .localUserPool({ path: target.workspaceRoot, name: target.poolName })
        .user(identity)
        .enable()
        .resolve();
      if (result.isErr()) {
        throw new UserError(result.unwrapErr().message);
      }
    } else {
      const result = await target.walde
        .site({ id: target.siteId })
        .userPool({ name: target.poolName })
        .user(identity)
        .enable()
        .resolve();
      if (result.isErr()) {
        throw new UserError(result.unwrapErr());
      }
    }

    this.presenter.presentUserEnabled({ user: label, pool: target.poolName });
  }
}
