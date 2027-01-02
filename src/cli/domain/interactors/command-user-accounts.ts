import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { linkedAccountsOfUser } from '@/cli/domain/interactors/linked-accounts-of-user';
import type { ResolveUserPoolTarget, ResolveUserPoolTargetInput } from '@/cli/domain/interactors/resolve-user-pool-target';
import { parseUserIdentityFlags, type UserIdentityFlagInput } from '@/cli/domain/interactors/user-identity-options';
import type { IUserAccountsPresenter } from '@/cli/domain/ports/presenters/i-user-accounts-presenter';
import { valueOf } from '@/cli/domain/utils/value-of';

export interface CommandUserAccountsOptions extends ResolveUserPoolTargetInput, UserIdentityFlagInput {
  readonly json: boolean;
}

/** `walde user accounts`: the accounts on WhatsApp and Telegram of a user. */
export class CommandUserAccounts {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserAccountsPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserAccountsOptions): Promise<void> {
    const { identity, label } = parseUserIdentityFlags(options);
    const target = await this.resolveUserPoolTarget.execute(options);
    const accounts = valueOf(await linkedAccountsOfUser({ target, identity }, this.makeWorkspace).list().resolve());
    if (options.json) {
      this.presenter.presentAccountsJson(accounts);
      return;
    }
    this.presenter.presentAccounts({ user: label, accounts });
  }
}
