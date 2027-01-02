import { MakeWaldeWorkspace, type IUserPoolAdminLog } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import {
  ResolveUserPoolTarget,
  type ResolveUserPoolTargetInput,
} from '@/cli/domain/interactors/resolve-user-pool-target';
import { parseAttributeFlags, parseLanguageFlag } from '@/cli/domain/interactors/user-identity-options';
import type { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';

export interface CommandUserCreateOptions extends ResolveUserPoolTargetInput {
  readonly email: string;
  readonly name?: string;
  readonly language?: string;
  readonly groups: readonly string[];
  readonly attributes: readonly string[];
}

export class CommandUserCreate {
  constructor(
    private readonly resolveUserPoolTarget: ResolveUserPoolTarget,
    private readonly presenter: IUserPresenter,
    private readonly makeWorkspace: typeof MakeWaldeWorkspace = MakeWaldeWorkspace,
  ) {}

  async execute(options: CommandUserCreateOptions): Promise<void> {
    const attributes = parseAttributeFlags(options.attributes);
    const language = parseLanguageFlag(options.language);
    const target = await this.resolveUserPoolTarget.execute(options);

    if (target.mode === 'local') {
      const localLines: string[] = [];
      const log: IUserPoolAdminLog = {
        writeLine(line: string): void {
          localLines.push(line);
        },
      };
      const base = this.makeWorkspace()
        .localUserPool({ path: target.workspaceRoot, name: target.poolName, log })
        .user({ email: options.email })
        .profile({ name: options.name ?? '', language, attributes });
      const future =
        options.groups.length > 0 ? base.groups(...options.groups).create() : base.create();
      const result = await future.resolve();
      if (result.isErr()) {
        throw new UserError(result.unwrapErr().message);
      }
      const created = result.unwrap();
      this.presenter.presentInvitedUser({
        // The pool stores the address lower-cased: echo what it stored.
        email: created.user.email,
        pool: target.poolName,
        groups: created.groups,
        local: true,
        localLines,
      });
      return;
    }

    const base = target.walde
      .site({ id: target.siteId })
      .userPool({ name: target.poolName })
      .user({ email: options.email })
      .profile({ name: options.name ?? '', language, attributes });
    const future =
      options.groups.length > 0 ? base.groups(...options.groups).create() : base.create();
    const result = await future.resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    const created = result.unwrap();
    this.presenter.presentInvitedUser({
      email: created.user.email,
      pool: target.poolName,
      groups: created.groups,
      local: false,
      localLines: [],
    });
  }
}
