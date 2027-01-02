import { MakeWaldeWorkspace } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { ResolveUserPoolTarget, ResolveUserPoolTargetInput } from '@/cli/domain/interactors/resolve-user-pool-target';
import { parseLanguageFlag, parseUserIdentityFlags, type UserIdentityFlagInput } from '@/cli/domain/interactors/user-identity-options';
import type { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';

export interface CommandUserUpdateOptions extends ResolveUserPoolTargetInput, UserIdentityFlagInput {
  readonly name?: string;
  readonly language?: string;
}

/** `walde user update`: the name and the language of a user. What no option names stays as it is. */
export class CommandUserUpdate {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserUpdateOptions): Promise<void> {
    const { identity, label } = parseUserIdentityFlags(options);
    const language = parseLanguageFlag(options.language);
    if (options.name === undefined && language === undefined) {
      throw new UserError('Say what to change with --name <name> or --language <language>.');
    }
    const target = await this.resolveUserPoolTarget.execute(options);
    const user = target.mode === 'local'
      ? this.makeWorkspace().localUserPool({ path: target.workspaceRoot, name: target.poolName }).user(identity)
      : target.walde.site({ id: target.siteId }).userPool({ name: target.poolName }).user(identity);
    const updated = await user.profile({ name: options.name, language }).update().resolve();
    if (updated.isErr()) {
      const error = updated.unwrapErr();
      throw new UserError(typeof error === 'string' ? error : error.message);
    }
    this.presenter.presentUserUpdated({ user: label, pool: target.poolName });
  }
}
