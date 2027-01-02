import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { linkedAccountsOfUser } from '@/cli/domain/interactors/linked-accounts-of-user';
import type { ResolveUserPoolTarget, ResolveUserPoolTargetInput } from '@/cli/domain/interactors/resolve-user-pool-target';
import { parseUserIdentityFlags, type UserIdentityFlagInput } from '@/cli/domain/interactors/user-identity-options';
import type { IUserAccountsPresenter } from '@/cli/domain/ports/presenters/i-user-accounts-presenter';
import { valueOf } from '@/cli/domain/utils/value-of';

export interface CommandUserUnlinkOptions extends ResolveUserPoolTargetInput, UserIdentityFlagInput {
  /** The id that `walde user accounts` prints. */
  readonly account: string;
  readonly json: boolean;
}

/** `walde user unlink`: ends the link of one account of a user. */
export class CommandUserUnlink {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserAccountsPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserUnlinkOptions): Promise<void> {
    const { identity, label } = parseUserIdentityFlags(options);
    const target = await this.resolveUserPoolTarget.execute(options);
    const accounts = linkedAccountsOfUser({ target, identity }, this.makeWorkspace);
    // The answer holds the accounts that are left, and the sentence names the channel of the one that is gone.
    const account = valueOf(await accounts.list().resolve()).find(({ id }) => id === options.account);
    if (account === undefined) {
      throw new UserError(`${label} has no account "${options.account}". walde user accounts lists the accounts of a user.`);
    }
    const left = valueOf(await accounts.unlink(account).resolve());
    if (options.json) {
      this.presenter.presentAccountsJson(left);
      return;
    }
    this.presenter.presentUnlinked({ user: label, channel: account.channel });
  }
}
