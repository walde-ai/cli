import { MakeWaldeAdmin } from '@walde.ai/sdk';
import type { CredentialsProvider, LinkedAccount, LinkedAccountPolicy, WaldeAdmin } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { type FormatWorkspaceLookup, ResolveFormatProject } from '@/cli/domain/interactors/format/resolve-format-project';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { ILinkedAccountPresenter } from '@/cli/domain/ports/presenters/i-linked-account-presenter';
import { valueOf } from '@/cli/domain/utils/value-of';

import { findLinkedAccount } from './find-linked-account';

export interface CommandLinkedAccountDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly configLoader: ILoadConfig;
  readonly workspaceLookup: FormatWorkspaceLookup;
}

/** Names an account as `list` prints it. */
export interface LinkedAccountOptions {
  readonly account: string;
  readonly channel?: string;
  readonly json: boolean;
}

export interface SetAgentOptions extends LinkedAccountOptions {
  readonly project?: string;
  readonly profile: string;
  readonly policy: string;
}

/** `walde linked-account`: which agent answers on the accounts on WhatsApp and Telegram that are linked to the people of the business. */
export class CommandLinkedAccount {
  constructor(private readonly deps: CommandLinkedAccountDependencies, private readonly presenter: ILinkedAccountPresenter) {}

  async list({ json }: { readonly json: boolean }): Promise<void> {
    const accounts = await listAccounts(await this.admin());
    if (json) {
      this.presenter.presentAccountsJson(accounts);
      return;
    }
    this.presenter.presentAccounts(accounts);
  }

  async setAgent({ json, policy, profile, project, ...wanted }: SetAgentOptions): Promise<void> {
    const agent = { projectId: await new ResolveFormatProject(this.deps.workspaceLookup).resolve(project), profile, policy: policyOf(policy) };
    const admin = await this.admin();
    const account = findLinkedAccount(await listAccounts(admin), wanted);
    this.present(valueOf(await admin.linkedAccount(account).setDefaultAgent(agent).resolve()), json);
  }

  async removeAgent({ json, ...wanted }: LinkedAccountOptions): Promise<void> {
    const admin = await this.admin();
    const account = findLinkedAccount(await listAccounts(admin), wanted);
    this.present(valueOf(await admin.linkedAccount(account).removeDefaultAgent().resolve()), json);
  }

  private present(changed: LinkedAccount, json: boolean): void {
    if (json) {
      this.presenter.presentChangedJson(changed);
      return;
    }
    this.presenter.presentChanged(changed);
  }

  private async admin(): Promise<WaldeAdmin> {
    const { s3ClientFactory, settings: { clientId, endpoint, region } } = await this.deps.configLoader.execute();
    return MakeWaldeAdmin({ credentialsProvider: this.deps.credentialsProvider, endpoint, clientId, region, s3ClientFactory });
  }
}

async function listAccounts(admin: WaldeAdmin): Promise<readonly LinkedAccount[]> {
  return valueOf(await admin.linkedAccounts().list().resolve());
}

function policyOf(text: string): LinkedAccountPolicy {
  if (text !== 'open' && text !== 'exclusive') {
    throw new UserError('The policy is "open" or "exclusive".');
  }
  return text;
}
