import { MakeWaldeWorkspace, type IUserPoolAdminLog } from '@walde.ai/sdk';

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

export interface CommandUserResetPasswordOptions
  extends ResolveUserPoolTargetInput,
    UserIdentityFlagInput {}

export class CommandUserResetPassword {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserResetPasswordOptions): Promise<void> {
    const { identity, label } = parseUserIdentityFlags(options);
    const target = await this.resolveUserPoolTarget.execute(options);

    if (target.mode === 'local') {
      const localLines: string[] = [];
      const log: IUserPoolAdminLog = {
        writeLine(line: string): void {
          localLines.push(line);
        },
      };
      const result = await this.makeWorkspace()
        .localUserPool({ path: target.workspaceRoot, name: target.poolName, log })
        .user(identity)
        .resetPassword()
        .resolve();
      if (result.isErr()) {
        throw new UserError(result.unwrapErr().message);
      }
      this.presenter.presentPasswordReset({
        user: label,
        pool: target.poolName,
        local: true,
        localLines,
      });
      return;
    }

    const result = await target.walde
      .site({ id: target.siteId })
      .userPool({ name: target.poolName })
      .user(identity)
      .resetPassword()
      .resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    this.presenter.presentPasswordReset({
      user: label,
      pool: target.poolName,
      local: false,
      localLines: [],
    });
  }
}
