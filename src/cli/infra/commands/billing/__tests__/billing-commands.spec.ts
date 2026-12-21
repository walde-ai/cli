import { afterEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, WaldeBillingError, WaldeSystemError } from '@walde.ai/sdk';
import type { S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import type { IBillingPresenter } from '@/cli/domain/ports/presenters/i-billing-presenter';
import { createBillingCommandGroup } from '@/cli/infra/commands/billing/index';
import { runBillingCommand } from '@/cli/infra/commands/billing/run-billing-command';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

/** The `walde billing` group (spec issues/2026-12-19-stripe-billing, spec-02): its commands, flags, and error path. */

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.gamma.walde.ai', wsEndpoint: 'wss://ws', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory,
};

const deps = {
  credentialsProvider: {} as never,
  configLoader: { execute: async () => new Config(SETTINGS) } as never,
};

function presenter(): IBillingPresenter {
  return { presentError: vi.fn() } as unknown as IBillingPresenter;
}

describe('walde billing registration', () => {
  it('registers the ten commands with their arguments and flags', () => {
    const group = createBillingCommandGroup(deps);
    const byName = new Map(group.commands.map((command) => [command.name(), command]));
    expect([...byName.keys()]).toEqual(['status', 'plans', 'plan', 'cancel', 'keep', 'buy', 'invoices', 'invoice', 'auto-top-up', 'pay']);
    const flags = (name: string) => byName.get(name)?.options.map((option) => option.long);
    const args = (name: string) => byName.get(name)?.registeredArguments.map((argument) => argument.name());
    expect(flags('status')).toEqual(expect.arrayContaining(['--json', '--stage']));
    expect(flags('plans')).toEqual(expect.arrayContaining(['--json']));
    expect(args('plan')).toEqual(['productId']);
    expect(flags('plan')).toEqual(expect.arrayContaining(['--yes', '--accept-terms']));
    expect(flags('cancel')).toEqual(expect.arrayContaining(['--yes']));
    expect(args('buy')).toEqual(['quantity']);
    expect(flags('buy')).toEqual(expect.arrayContaining(['--yes', '--accept-terms']));
    expect(flags('invoices')).toEqual(expect.arrayContaining(['--limit', '--before', '--json']));
    expect(args('invoice')).toEqual(['number']);
    const autoTopUp = byName.get('auto-top-up');
    expect(autoTopUp?.commands.map((command) => command.name())).toEqual(['set', 'on', 'off']);
    expect(autoTopUp?.commands[0]?.options.map((option) => option.long)).toEqual(expect.arrayContaining(['--below', '--buy', '--limit']));
    expect(flags('pay')).toEqual(expect.arrayContaining(['--yes']));
  });
});

describe('runBillingCommand', () => {
  afterEach(() => { vi.mocked(MakeWaldeAdmin).mockReset(); });

  it('prints a user or SDK error with the hub address of the environment', async () => {
    vi.mocked(MakeWaldeAdmin).mockReturnValue({ billing: () => ({}), usage: () => ({}) } as unknown as WaldeAdmin);
    const view = presenter();
    const refusal = new WaldeBillingError('card-required', 'Add a card first.');
    await runBillingCommand(deps, async () => { throw refusal; }, view);
    expect(view.presentError).toHaveBeenCalledWith(refusal, 'https://hub.gamma.walde.ai/settings/billing');

    const userError = new UserError('No invoice WLD-1.');
    await runBillingCommand(deps, async () => { throw userError; }, view);
    expect(view.presentError).toHaveBeenLastCalledWith(userError, 'https://hub.gamma.walde.ai/settings/billing');

    const outage = new WaldeSystemError('Stripe is unavailable', new Error('Stripe is unavailable'));
    await runBillingCommand(deps, async () => { throw outage; }, view);
    expect(view.presentError).toHaveBeenLastCalledWith(outage, 'https://hub.gamma.walde.ai/settings/billing');
  });

  it('runs the interactor with the context it opened', async () => {
    const billing = { kind: 'billing' };
    vi.mocked(MakeWaldeAdmin).mockReturnValue({ billing: () => billing, usage: () => ({}) } as unknown as WaldeAdmin);
    const seen: unknown[] = [];
    await runBillingCommand(deps, async (context) => { seen.push(context.billing, context.hubUrl); }, presenter());
    expect(seen).toEqual([billing, 'https://hub.gamma.walde.ai/settings/billing']);
  });
});
