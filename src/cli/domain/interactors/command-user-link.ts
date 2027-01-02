import { MakeWaldeWorkspace, SITE_USER_ACCOUNT_CHANNELS, type SiteUserAccountChannel } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { linkedAccountsOfUser } from '@/cli/domain/interactors/linked-accounts-of-user';
import type { ResolveUserPoolTarget, ResolveUserPoolTargetInput } from '@/cli/domain/interactors/resolve-user-pool-target';
import { parseUserIdentityFlags, type UserIdentityFlagInput } from '@/cli/domain/interactors/user-identity-options';
import type { IUserAccountsPresenter } from '@/cli/domain/ports/presenters/i-user-accounts-presenter';
import { valueOf } from '@/cli/domain/utils/value-of';

export interface CommandUserLinkOptions extends ResolveUserPoolTargetInput, UserIdentityFlagInput {
  readonly channel: string;
  /** The port `walde dev` serves on, for a local pool. */
  readonly port?: number;
  readonly json: boolean;
}

/** `walde user link`: a code with which a user links their own account on a channel. */
export class CommandUserLink {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserAccountsPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserLinkOptions): Promise<void> {
    const { identity, label } = parseUserIdentityFlags(options);
    const channel = channelOf(options.channel);
    const target = await this.resolveUserPoolTarget.execute(options);
    const code = valueOf(await linkedAccountsOfUser({ target, identity, port: options.port }, this.makeWorkspace).createCode({ channel }).resolve());
    if (options.json) {
      this.presenter.presentCodeJson(code);
      return;
    }
    this.presenter.presentCode({ user: label, code, isLocal: target.mode === 'local' });
  }
}

function channelOf(text: string): SiteUserAccountChannel {
  const channel = SITE_USER_ACCOUNT_CHANNELS.find((each) => each === text);
  if (channel === undefined) {
    throw new UserError(`"${text}" is not a channel. The channels are ${SITE_USER_ACCOUNT_CHANNELS.join(' and ')}.`);
  }
  return channel;
}
