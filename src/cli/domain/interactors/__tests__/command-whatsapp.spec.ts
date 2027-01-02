import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MakeWaldeAdmin, WaldeWhatsAppError, err, ok } from '@walde.ai/sdk';
import type { CredentialsProvider, S3ClientFactory, WaldeAdmin, WhatsAppNumber, WhatsAppStage } from '@walde.ai/sdk';

import { Config } from '@/cli/domain/entities/Config';
import { UserError } from '@/cli/domain/exceptions';
import { hubPageUrl } from '@/cli/domain/interactors/hub-page-url';
import { CommandWhatsApp } from '@/cli/domain/interactors/whatsapp/command-whatsapp';
import type { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IWhatsAppPresenter } from '@/cli/domain/ports/presenters/i-whatsapp-presenter';

vi.mock('@walde.ai/sdk', async (importOriginal) => ({ ...(await importOriginal<typeof import('@walde.ai/sdk')>()), MakeWaldeAdmin: vi.fn() }));

/** `walde whatsapp` (spec issues/2026-12-23-whatsapp-connector, spec-01) over a fake admin client. */

const NUMBER: WhatsAppNumber = {
  id: '106540352242922', messagingAccountId: '5', phoneNumber: '+390230561180', displayName: 'Panificio Borvano', state: 'active', problems: [], quality: 'high',
  connectedAt: '2026-12-26T10:00:00.000Z', usedBy: { projectId: 'p-1', stage: 'prod', identifier: 'default' },
};
const STAGES: WhatsAppStage[] = [{ stage: 'prod', receivers: [], numbers: [{ identifier: 'default', number: NUMBER }] }, { stage: 'dev', receivers: [], numbers: [] }];
const TEMPLATES = [{ name: 'order-ready', language: 'it', category: 'UTILITY', body: 'Pronto.', status: 'approved', rejectionReason: '', approvedBody: '' }];
const USE = { number: '+39 02 3056 1180', stage: 'dev', identifier: 'default', move: false };

const resolving = (value: unknown) => ({ resolve: async () => value });

function setUp({ numbers, terminal, confirm }: { numbers: WhatsAppNumber[]; terminal: boolean; confirm: boolean }) {
  const use = vi.fn((_input: unknown): unknown => resolving(ok(STAGES[1])));
  const release = vi.fn((_input: unknown) => resolving(ok(undefined)));
  const stage = vi.fn((_input: unknown) => ({ whatsapp: () => ({ use, release }) }));
  const project = ({ id }: { id: string }) => ({
    get: () => resolving(id === 'p-gone' ? err(new WaldeWhatsAppError('number-in-use', 'gone')) : ok({ name: id === 'p-1' ? 'Bakery Demo' : 'Other', stages: [{ name: 'prod' }, { name: 'dev' }] })),
    whatsapp: () => ({ get: () => resolving(ok(STAGES)) }),
    stage,
  });
  const number = ({ id }: { id: string }) => ({ templates: () => ({ list: () => resolving(id === NUMBER.id ? ok(TEMPLATES) : err(new WaldeWhatsAppError('number-in-use', 'gone'))) }) });
  vi.mocked(MakeWaldeAdmin).mockReturnValue({ project, whatsapp: () => ({ number, numbers: () => ({ list: () => resolving(ok(numbers)) }) }) } as unknown as WaldeAdmin);
  const presenter = {
    presentStatus: vi.fn(), presentStatusJson: vi.fn(), hasTerminal: () => terminal, confirmMove: vi.fn(async (_move: unknown) => confirm), confirmRename: vi.fn(async (_rename: unknown) => confirm),
    presentMoveDeclined: vi.fn(), presentUsed: vi.fn(), presentReleased: vi.fn(), presentReceived: vi.fn(), presentTemplates: vi.fn(), presentTemplateCreated: vi.fn(), presentError: vi.fn(),
  };
  const settings = { endpoint: 'https://api.gamma.walde.ai', wsEndpoint: 'wss://ws', clientId: 'c', region: 'eu-central-1', userPoolId: 'p', s3ClientFactory: {} as S3ClientFactory };
  const command = new CommandWhatsApp({
    credentialsProvider: {} as CredentialsProvider,
    configLoader: { execute: async () => new Config(settings) } as unknown as ILoadConfig,
    workspaceLookup: { findWorkspace: async () => ({ projectId: 'p-1' }) },
  }, presenter satisfies IWhatsAppPresenter);
  return { command, presenter, use, release, stage };
}

beforeEach(() => { vi.mocked(MakeWaldeAdmin).mockReset(); });

describe('walde whatsapp', () => {
  it('prints the stages of the project, or the answer of the API', async () => {
    const { command, presenter } = setUp({ numbers: [], terminal: false, confirm: false });
    await command.status({ json: false });
    await command.status({ json: true });
    expect(presenter.presentStatus).toHaveBeenCalledWith('Bakery Demo', STAGES);
    expect(presenter.presentStatusJson).toHaveBeenCalledWith(STAGES);
  });

  it('lists the templates of a stage in the account of each of its numbers', async () => {
    const { command, presenter } = setUp({ numbers: [], terminal: false, confirm: false });
    await command.listTemplates({ stage: 'prod' });
    await command.listTemplates({ stage: 'dev' });
    expect(presenter.presentTemplates.mock.calls).toEqual([['prod', [{ identifier: 'default', templates: TEMPLATES }]], ['dev', []]]);
    await expect(command.listTemplates({ stage: 'beta' })).rejects.toThrow('has no stage "beta"');
  });

  it('asks before it takes the number from another stage, and moves it on a yes', async () => {
    const { command, presenter, use, stage } = setUp({ numbers: [NUMBER], terminal: true, confirm: true });
    await command.use(USE);
    expect(presenter.confirmMove).toHaveBeenCalledWith({ phoneNumber: NUMBER.phoneNumber, projectName: 'Bakery Demo', fromStage: 'prod', toStage: 'dev' });
    expect(stage).toHaveBeenCalledWith({ name: 'dev' });
    expect(use).toHaveBeenCalledWith({ numberId: NUMBER.id, identifier: 'default', move: true });
    expect(presenter.presentUsed).toHaveBeenCalledWith({ stage: 'dev', identifier: 'default', number: NUMBER });
  });

  it('changes nothing on a no', async () => {
    const { command, presenter, use } = setUp({ numbers: [NUMBER], terminal: true, confirm: false });
    await command.use(USE);
    expect(use).not.toHaveBeenCalled();
    expect(presenter.presentMoveDeclined).toHaveBeenCalled();
  });

  it.each([
    ['p-2', 'Other'],
    ['p-gone', 'p-gone'],
  ])('stops without a terminal and names who uses the number (%s)', async (projectId, name) => {
    const { command, use } = setUp({ numbers: [{ ...NUMBER, usedBy: { projectId, stage: 'prod', identifier: 'default' } }], terminal: false, confirm: true });
    await expect(command.use(USE)).rejects.toThrow(`+39 02 3056 1180 is used by ${name} prod. Pass --move to move it to dev.`);
    expect(use).not.toHaveBeenCalled();
  });

  it.each([
    ['--move was passed', { ...USE, move: true }, NUMBER, true],
    ['the stage has it already', { ...USE, stage: 'prod' }, NUMBER, false],
    ['--move was passed for a new identifier', { ...USE, stage: 'prod', identifier: 'bookings', move: true }, NUMBER, true],
    ['nobody uses it', USE, { ...NUMBER, usedBy: null }, false],
    ['it is named by its id', { ...USE, number: NUMBER.id }, { ...NUMBER, usedBy: null }, false],
  ])('asks nothing when %s', async (_case, options, number, move) => {
    const { command, presenter, use } = setUp({ numbers: [number], terminal: true, confirm: false });
    await command.use(options);
    expect(presenter.confirmMove).not.toHaveBeenCalled();
    expect(presenter.confirmRename).not.toHaveBeenCalled();
    expect(use).toHaveBeenCalledWith({ numberId: NUMBER.id, identifier: options.identifier, move });
  });

  it('asks before it renames the identifier of a number the stage has', async () => {
    const RENAME = { ...USE, stage: 'prod', identifier: 'bookings' };
    const yes = setUp({ numbers: [NUMBER], terminal: true, confirm: true });
    await yes.command.use(RENAME);
    expect(yes.presenter.confirmRename).toHaveBeenCalledWith({ phoneNumber: NUMBER.phoneNumber, stage: 'prod', fromIdentifier: 'default', toIdentifier: 'bookings' });
    expect(yes.use).toHaveBeenCalledWith({ numberId: NUMBER.id, identifier: 'bookings', move: false });

    const no = setUp({ numbers: [NUMBER], terminal: true, confirm: false });
    await no.command.use(RENAME);
    expect(no.use).not.toHaveBeenCalled();
    expect(no.presenter.presentMoveDeclined).toHaveBeenCalled();

    const piped = setUp({ numbers: [NUMBER], terminal: false, confirm: true });
    await expect(piped.command.use(RENAME)).rejects.toThrow('prod uses +39 02 3056 1180 as default. Pass --move to rename it to bookings.');
    expect(piped.use).not.toHaveBeenCalled();
  });

  it('points to the hub when no number is connected, and names the numbers when the wanted one is not', async () => {
    await expect(setUp({ numbers: [], terminal: false, confirm: false }).command.use(USE)).rejects.toThrow('no WhatsApp number is connected. Connect one at https://hub.gamma.walde.ai/settings/connections');
    await expect(setUp({ numbers: [NUMBER], terminal: false, confirm: false }).command.use({ ...USE, number: '+1' })).rejects.toThrow('Connected: +39 02 3056 1180.');
    await expect(setUp({ numbers: [NUMBER], terminal: false, confirm: false }).command.use({ ...USE, stage: 'qa' })).rejects.toBeInstanceOf(UserError);
  });

  it('passes on a refusal of the platform', async () => {
    const { command, use } = setUp({ numbers: [{ ...NUMBER, usedBy: null }], terminal: false, confirm: false });
    const refusal = new WaldeWhatsAppError('identifier-taken', 'Another number of dev is default.');
    use.mockReturnValue(resolving(err(refusal)));
    await expect(command.use(USE)).rejects.toBe(refusal);
  });

  it('releases a number by its identifier', async () => {
    const { command, presenter, release } = setUp({ numbers: [], terminal: false, confirm: false });
    await command.release({ stage: 'prod', identifier: 'bookings' });
    expect(release).toHaveBeenCalledWith({ identifier: 'bookings' });
    expect(presenter.presentReleased).toHaveBeenCalledWith({ stage: 'prod', identifier: 'bookings' });
  });
});

it.each([
  ['https://api.walde.ai', 'https://hub.walde.ai/x'], ['https://api.beta.walde.ai', 'https://hub.beta.walde.ai/x'], ['http://localhost:3000', 'https://hub.walde.ai/x'], ['', 'https://hub.walde.ai/x'],
])('the hub of %s', (endpoint, url) => {
  expect(hubPageUrl(endpoint, '/x')).toBe(url);
});
