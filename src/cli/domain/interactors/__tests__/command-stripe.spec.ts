import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, WaldeStripeError, err, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, S3ClientFactory, StripeConnection, StripeStage, WaldeAdmin } from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { CommandStripe } from '@/cli/domain/interactors/stripe/command-stripe';
import { CommandStripeConnect } from '@/cli/domain/interactors/stripe/command-stripe-connect';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IStripePresenter } from '@/cli/domain/ports/presenters/i-stripe-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({ ...(await importOriginal<typeof import('@walde.ai/sdk')>()), MakeWaldeAdmin: vi.fn() }));

/** `walde stripe` (spec issues/2026-12-23-stripe-connector, spec-01) over a fake admin client. */

const TEST: StripeConnection = {
  id: 'acct_1-test', accountId: 'acct_1', mode: 'test', method: 'keys', name: 'Panificio Borvano', keyEnding: '9Hx2', state: 'active', problems: [], usedBy: [], lastEventAt: '',
};
const LIVE: StripeConnection = { ...TEST, id: 'acct_1-live', mode: 'live' };
const STAGES: StripeStage[] = [{ stage: 'prod', connection: null, receivers: [] }, { stage: 'dev', connection: TEST, receivers: [] }];
const USE = { account: 'Panificio Borvano', stage: 'dev', live: false, yes: false };

const resolving = (value: unknown) => ({ resolve: async () => value });

function setUp({ connections = [TEST, LIVE], confirm = true, stdin = null }: { connections?: StripeConnection[]; confirm?: boolean; stdin?: string | null }) {
  const use = vi.fn((_input: unknown): unknown => resolving(ok(STAGES[1])));
  const release = vi.fn(() => resolving(ok(undefined)));
  const connect = vi.fn((_input: unknown): unknown => resolving(ok(TEST)));
  const stage = vi.fn((_input: unknown) => ({ stripe: () => ({ use, release }) }));
  const project = () => ({
    get: () => resolving(ok({ name: 'Bakery Demo', stages: [{ name: 'prod' }, { name: 'dev' }] })),
    stripe: () => ({ get: () => resolving(ok(STAGES)) }),
    stage,
  });
  vi.mocked(MakeWaldeAdmin).mockReturnValue({
    project, stripe: () => ({ connections: () => ({ list: () => resolving(ok(connections)), connect }) }),
  } as unknown as WaldeAdmin);
  const presenter = {
    promptSecretKey: vi.fn(async () => ' typed-secret '), promptPublishableKey: vi.fn(async () => 'typed-publishable'), presentConnected: vi.fn(),
    confirmLive: vi.fn(async (_stage: string) => confirm), presentDeclined: vi.fn(), presentUsed: vi.fn(), presentReleased: vi.fn(),
    presentStatus: vi.fn(), presentStatusJson: vi.fn(), presentError: vi.fn(),
  };
  const settings = { endpoint: 'https://api.gamma.walde.ai', wsEndpoint: 'wss://ws', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory };
  const deps = {
    credentialsProvider: {} as CredentialsProvider,
    configLoader: { execute: async () => new Config(settings) } as unknown as ILoadConfig,
    workspaceLookup: { findWorkspace: async () => ({ projectId: 'p-1' }) },
    stdin: { isTTY: () => stdin === null, readAll: async () => stdin ?? '' },
  };
  const command = new CommandStripe(deps, presenter satisfies IStripePresenter);
  return { command, connector: new CommandStripeConnect(deps, presenter), presenter, use, release, stage, connect };
}

beforeEach(() => { vi.mocked(MakeWaldeAdmin).mockReset(); });

describe('walde stripe connect', () => {
  it('asks for the two keys, the secret one hidden, and names the account', async () => {
    const { connector, connect, presenter } = setUp({});
    await connector.execute({ fromStdin: false });
    expect(connect).toHaveBeenCalledWith({ secretKey: 'typed-secret', publishableKey: 'typed-publishable' });
    expect(presenter.presentConnected).toHaveBeenCalledWith(TEST);
  });

  it('reads the two lines of stdin, and asks nothing', async () => {
    const { connector, connect, presenter } = setUp({ stdin: 'piped-secret\r\npiped-publishable\n' });
    await connector.execute({ fromStdin: true });
    expect(connect).toHaveBeenCalledWith({ secretKey: 'piped-secret', publishableKey: 'piped-publishable' });
    expect(presenter.promptSecretKey).not.toHaveBeenCalled();
  });

  it.each([
    ['one line', { stdin: 'piped-secret\n', fromStdin: true }, /two lines/],
    ['three lines', { stdin: 'piped-secret\nb\nc', fromStdin: true }, /two lines/],
    ['no terminal and no --from-stdin', { stdin: 'piped-secret', fromStdin: false }, /--from-stdin/],
  ])('refuses %s without repeating a key', async (_case, { stdin, fromStdin }, message) => {
    const { connector, connect } = setUp({ stdin });
    const error: Error = await connector.execute({ fromStdin }).then(() => { throw new Error('connected'); }, (reason: Error) => reason);
    expect(error).toBeInstanceOf(UserError);
    expect(error.message).toMatch(message);
    expect(error.message).not.toContain('piped-secret');
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses an empty answer, and passes on what the platform refuses', async () => {
    const { connector, connect, presenter } = setUp({});
    presenter.promptSecretKey.mockResolvedValueOnce('  ');
    await expect(connector.execute({ fromStdin: false })).rejects.toThrow('The secret or restricted key must not be empty.');
    const refusal = new WaldeStripeError('account-taken', 'another Walde account uses this Stripe account');
    connect.mockReturnValueOnce(resolving(err(refusal)));
    await expect(connector.execute({ fromStdin: false })).rejects.toBe(refusal);
  });
});

describe('walde stripe', () => {
  it('prints the stages of the project, or the answer of the API', async () => {
    const { command, presenter } = setUp({});
    await command.status({ json: false });
    await command.status({ json: true });
    expect(presenter.presentStatus).toHaveBeenCalledWith('Bakery Demo', STAGES);
    expect(presenter.presentStatusJson).toHaveBeenCalledWith(STAGES);
  });

  it('gives a stage the test account without a question', async () => {
    const { command, presenter, use, stage } = setUp({});
    await command.use(USE);
    expect(stage).toHaveBeenCalledWith({ name: 'dev' });
    expect(use).toHaveBeenCalledWith({ connectionId: 'acct_1-test', live: false });
    expect(presenter.confirmLive).not.toHaveBeenCalled();
    expect(presenter.presentUsed).toHaveBeenCalledWith({ stage: 'dev', connection: TEST });
  });

  it('asks before a stage charges real cards, unless --yes answers', async () => {
    const { command, presenter, use } = setUp({});
    await command.use({ ...USE, stage: 'prod', live: true });
    expect(presenter.confirmLive).toHaveBeenCalledWith('prod');
    await command.use({ ...USE, stage: 'prod', live: true, yes: true });
    expect(presenter.confirmLive).toHaveBeenCalledTimes(1);
    expect(use.mock.calls).toEqual([[{ connectionId: 'acct_1-live', live: true }], [{ connectionId: 'acct_1-live', live: true }]]);
  });

  it('changes nothing on a no', async () => {
    const { command, presenter, use } = setUp({ confirm: false });
    await command.use({ ...USE, stage: 'prod', live: true });
    expect(presenter.presentDeclined).toHaveBeenCalled();
    expect(use).not.toHaveBeenCalled();
  });

  it('takes the id of one of two accounts with the same name', async () => {
    const { command, use } = setUp({ connections: [TEST, { ...TEST, id: 'acct_2-test' }] });
    await expect(command.use(USE)).rejects.toThrow('2 test accounts are called Panificio Borvano. Use the id of one: acct_1-test, acct_2-test.');
    await command.use({ ...USE, account: 'acct_2-test' });
    expect(use).toHaveBeenCalledWith({ connectionId: 'acct_2-test', live: false });
  });

  it.each([
    ['no account at all', { connections: [] }, USE, 'no Stripe account is connected. Run walde stripe connect.'],
    ['an account that is live only', { connections: [LIVE] }, USE, 'Panificio Borvano is connected as a live account. Pass --live to charge real cards.'],
    ['an account that is test only', { connections: [TEST] }, { ...USE, live: true }, 'Panificio Borvano is connected as a test account. Leave out --live, or connect its live keys.'],
    ['the id of a live account without --live', {}, { ...USE, account: 'acct_1-live' }, 'acct_1-live is connected as a live account. Pass --live to charge real cards.'],
    ['another name', {}, { ...USE, account: 'Forno' }, 'Forno is not a connected Stripe account. Connected: Panificio Borvano (test), Panificio Borvano (live).'],
    ['another stage', {}, { ...USE, stage: 'staging' }, 'Project Bakery Demo has no stage "staging". Its stages: prod, dev.'],
  ])('refuses %s', async (_case, world, options, message) => {
    const { command, use } = setUp(world);
    await expect(command.use(options)).rejects.toThrow(message);
    expect(use).not.toHaveBeenCalled();
  });

  it('takes the account from a stage', async () => {
    const { command, presenter, release, stage } = setUp({});
    await command.release({ stage: 'dev' });
    expect(stage).toHaveBeenCalledWith({ name: 'dev' });
    expect(release).toHaveBeenCalled();
    expect(presenter.presentReleased).toHaveBeenCalledWith({ stage: 'dev' });
  });
});
