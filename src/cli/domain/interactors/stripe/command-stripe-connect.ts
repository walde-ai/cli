import { type CredentialsProvider, MakeWaldeAdmin } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import type { StdinReader } from '@/cli/domain/interactors/command-env-set';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IStripePresenter } from '@/cli/domain/ports/presenters/i-stripe-presenter';

/**
 * `walde stripe connect` (spec issues/2026-12-23-stripe-connector, spec-01):
 * connects a Stripe account with its two keys. They come from prompts or from
 * stdin and never from an argument, which the history of the shell would keep.
 */
export class CommandStripeConnect {
  constructor(
    private readonly deps: { readonly credentialsProvider: CredentialsProvider; readonly configLoader: ILoadConfig; readonly stdin: StdinReader },
    private readonly presenter: IStripePresenter,
  ) {}

  async execute({ fromStdin }: { readonly fromStdin: boolean }): Promise<void> {
    const keys = fromStdin ? await this.readKeys() : await this.askForKeys();
    const { settings, s3ClientFactory } = await this.deps.configLoader.execute();
    const walde = MakeWaldeAdmin({
      credentialsProvider: this.deps.credentialsProvider,
      endpoint: settings.endpoint,
      clientId: settings.clientId,
      region: settings.region,
      s3ClientFactory,
    });
    const connected = await walde.stripe().connections().connect(keys).resolve();
    if (connected.isErr()) throw connected.unwrapErr();
    this.presenter.presentConnected(connected.unwrap());
  }

  private async readKeys(): Promise<{ secretKey: string; publishableKey: string }> {
    const lines = (await this.deps.stdin.readAll()).split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '');
    const [secretKey, publishableKey] = lines;
    if (secretKey === undefined || publishableKey === undefined || lines.length > 2) {
      throw new UserError('--from-stdin reads two lines: the secret or restricted key, then the publishable key.');
    }
    return { secretKey, publishableKey };
  }

  private async askForKeys(): Promise<{ secretKey: string; publishableKey: string }> {
    if (!this.deps.stdin.isTTY()) {
      throw new UserError('Cannot ask for a key without an interactive terminal. Pipe the two keys, one on each line, to: walde stripe connect --from-stdin');
    }
    const secretKey = required(await this.presenter.promptSecretKey(), 'secret or restricted');
    return { secretKey, publishableKey: required(await this.presenter.promptPublishableKey(), 'publishable') };
  }
}

function required(typed: string, name: string): string {
  const key = typed.trim();
  if (key === '') throw new UserError(`The ${name} key must not be empty.`);
  return key;
}
