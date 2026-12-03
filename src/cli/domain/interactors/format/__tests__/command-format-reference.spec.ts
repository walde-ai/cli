import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MakeWaldeAdmin, ok, err } from '@walde.ai/sdk';
import type { CredentialsProvider, FormatDefinition, Result, S3ClientFactory, WaldeAdmin, WaldeAdminConfigData } from '@walde.ai/sdk';

import { CommandFormatCreate } from '@/cli/domain/interactors/format/command-format-create';
import { CommandFormatEdit } from '@/cli/domain/interactors/format/command-format-edit';
import { Config } from '@/cli/domain/entities/Config';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IFormatPresenter } from '@/cli/domain/ports/presenters/i-format-presenter';

/**
 * The interactive format flows with a reference or select type (spec
 * issues/2026-12-01-reference-fields): before prompting for a reference
 * field's target, the command fetches the project's formats through the SDK
 * and hands them to the presenter; a select field's options are prompted one
 * at a time and its default re-prompts until it is empty or one of them.
 */

vi.mock('@walde.ai/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@walde.ai/sdk')>()),
  MakeWaldeAdmin: vi.fn(),
}));

const PROJECT_ID = 'proj-1';
const BRAND_ID = 'e5jrdtqzo5as44zrr3s95';
const TAG_ID = 'e5jrdtqzo5as44zrr3s96';

const SETTINGS: WaldeAdminConfigData = {
  endpoint: 'https://api.walde.test',
  wsEndpoint: 'wss://ws.walde.test',
  clientId: 'client-id',
  region: 'eu-central-1',
  userPoolId: 'eu-central-1_pool',
  s3ClientFactory: {} as S3ClientFactory,
};

const PROJECT_FORMATS: FormatDefinition[] = [
  {
    id: BRAND_ID, projectId: PROJECT_ID, name: 'Brand', createdAt: 't', updatedAt: 't',
    fields: [{ name: 'name', friendlyName: 'Name', description: '', type: 'string', defaultValue: '', referenceFormatId: '', options: [] }],
  },
];

type FormatResult = Result<FormatDefinition[], string>;

/** What the presenter receives: the project's formats as bare choices. */
const FORMAT_CHOICES = PROJECT_FORMATS.map(({ id, name }) => ({ id, name }));

function makePresenter(overrides: Partial<Record<keyof IFormatPresenter, ReturnType<typeof vi.fn>>> = {}) {
  const calls: string[] = [];
  const presenter = {
    startFormatOperation: vi.fn(),
    stopFormatOperation: vi.fn(),
    presentFormats: vi.fn(),
    requestFormatName: vi.fn(async () => { calls.push('name'); return 'Catalogo'; }),
    requestFieldType: vi.fn(async () => { calls.push('type'); return 'reference'; }),
    requestFieldLabel: vi.fn(async () => { calls.push('label'); return 'Brand'; }),
    requestFieldDescription: vi.fn(async () => { calls.push('description'); return ''; }),
    requestFieldDefault: vi.fn(async () => { calls.push('default'); return ''; }),
    requestAddAnotherField: vi.fn(async () => false),
    requestEditAnotherField: vi.fn(async () => true),
    requestDeleteConfirmation: vi.fn(),
    presentFormatCreated: vi.fn(),
    presentFormatEdited: vi.fn(),
    presentFormatDeleted: vi.fn(),
    presentDeletionCancelled: vi.fn(),
    requestFieldReferenceFormat: vi.fn(async (context: { formats: unknown[]; currentFormatId?: string }) => { calls.push(`reference:${context.formats.length}`); return BRAND_ID; }),
    requestFieldSelectOptions: vi.fn(async () => { calls.push('options'); return ['Lazio', 'Umbria']; }),
    showNotice: vi.fn(),
    showError: vi.fn(),
    ...overrides,
  };
  return { presenter: presenter as unknown as IFormatPresenter, mocks: presenter, calls };
}

function makeSdk(listOutcome: FormatResult = ok(PROJECT_FORMATS)) {
  const list = vi.fn(() => ({ resolve: async () => listOutcome }));
  /** The SDK answers a create or edit with the definition it was given, as the server does. */
  const echo = (params: { name: string; fields: FormatDefinition['fields'] }) =>
    ({ resolve: async () => ok({ ...PROJECT_FORMATS[0]!, id: 'new-id', name: params.name, fields: params.fields }) });
  const create = vi.fn(echo);
  const edit = vi.fn(echo);
  const get = vi.fn(() => ({ resolve: async () => ok(PROJECT_FORMATS[0]!) }));
  const walde = { formats: vi.fn(() => ({ list, create, edit, get })) };
  vi.mocked(MakeWaldeAdmin).mockReturnValue(walde as unknown as WaldeAdmin);
  return { list, create, edit, get };
}

describe('CommandFormatCreate — interactive reference and select fields', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
  });

  afterEach(() => {
    delete (process.stdin as { isTTY?: boolean }).isTTY;
    vi.restoreAllMocks();
  });

  it('fetches the project formats before prompting a reference target, and submits the field with its target', async () => {
    const sdk = makeSdk();
    const { presenter, mocks } = makePresenter();
    const loadConfig = vi.fn<ILoadConfig['execute']>().mockResolvedValue(new Config(SETTINGS));
    const command = new CommandFormatCreate({} as CredentialsProvider, presenter, { execute: loadConfig } as unknown as ILoadConfig);

    await command.execute({ projectId: PROJECT_ID });

    expect(sdk.list).toHaveBeenCalledTimes(1);
    expect(mocks.requestFieldReferenceFormat).toHaveBeenCalledTimes(1);
    expect(mocks.requestFieldReferenceFormat).toHaveBeenCalledWith({ formats: FORMAT_CHOICES });
    expect(sdk.create).toHaveBeenCalledWith({ name: 'Catalogo', fields: [
      { friendlyName: 'Brand', description: '', type: 'reference', defaultValue: '', referenceFormatId: BRAND_ID, options: [] },
    ] });
    expect(mocks.presentFormatCreated).toHaveBeenCalledWith(expect.objectContaining({
      fields: [expect.objectContaining({ friendlyName: 'Brand', type: 'reference', referenceFormatId: BRAND_ID, options: [] })],
    }));
  });

  it('prompts a select field\'s options and re-prompts its default until it is empty or one of them', async () => {
    const sdk = makeSdk();
    const defaults = ['Toscana', 'Lazio'];
    const { presenter, mocks, calls } = makePresenter({
      requestFieldType: vi.fn(async () => 'select'),
      requestFieldDefault: vi.fn(async (context: { notice?: string }) => { calls.push(`default:${context.notice ?? ''}`); return defaults.shift()!; }),
    });
    const command = new CommandFormatCreate({} as CredentialsProvider, presenter, loadConfigStub());

    await command.execute({ projectId: PROJECT_ID });

    expect(mocks.requestFieldSelectOptions).toHaveBeenCalledWith({});
    expect(mocks.requestFieldDefault).toHaveBeenCalledTimes(2);
    expect(mocks.requestFieldDefault.mock.calls[1]![0].notice).toMatch(/Toscana/);
    // A select field consults no format list: only a reference type does.
    expect(sdk.list).not.toHaveBeenCalled();
    expect(sdk.create).toHaveBeenCalledWith({ name: 'Catalogo', fields: [
      { friendlyName: 'Brand', description: '', type: 'select', defaultValue: 'Lazio', referenceFormatId: '', options: ['Lazio', 'Umbria'] },
    ] });
  });

  it('surfaces a failed format listing and submits nothing', async () => {
    const sdk = makeSdk(err('formats unavailable'));
    const { presenter, mocks } = makePresenter();
    const command = new CommandFormatCreate({} as CredentialsProvider, presenter, loadConfigStub());

    await command.execute({ projectId: PROJECT_ID });

    expect(mocks.requestFieldReferenceFormat).not.toHaveBeenCalled();
    expect(sdk.create).not.toHaveBeenCalled();
    expect(mocks.showError).toHaveBeenCalledWith('formats unavailable');
  });

  it('does not touch the SDK in flag mode, and submits the parsed reference and select fields', async () => {
    const sdk = makeSdk();
    const { presenter } = makePresenter();
    const command = new CommandFormatCreate({} as CredentialsProvider, presenter, loadConfigStub());

    await command.execute({
      projectId: PROJECT_ID,
      name: 'Catalogo',
      fields: [`Brand:reference=${BRAND_ID}`, 'Region:select=Lazio|Umbria:Lazio', 'Title:string:'],
    });

    expect(sdk.list).not.toHaveBeenCalled();
    expect(sdk.create).toHaveBeenCalledWith({ name: 'Catalogo', fields: [
      { friendlyName: 'Brand', description: '', type: 'reference', defaultValue: '', referenceFormatId: BRAND_ID, options: [] },
      { friendlyName: 'Region', description: '', type: 'select', defaultValue: 'Lazio', referenceFormatId: '', options: ['Lazio', 'Umbria'] },
      { friendlyName: 'Title', description: '', type: 'string', defaultValue: '', referenceFormatId: '', options: [] },
    ] });
  });
});

describe('CommandFormatEdit — interactive reference fields', () => {
  beforeEach(() => {
    vi.mocked(MakeWaldeAdmin).mockReset();
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
  });

  afterEach(() => {
    delete (process.stdin as { isTTY?: boolean }).isTTY;
    vi.restoreAllMocks();
  });

  it('prefills the current target when a reference field is edited', async () => {
    const sdk = makeSdk();
    sdk.get.mockReturnValue({ resolve: async () => ok({
      ...PROJECT_FORMATS[0]!,
      id: 'fmt-catalogo',
      name: 'Catalogo',
      fields: [
        { name: 'brand', friendlyName: 'Brand', description: '', type: 'reference', defaultValue: '', referenceFormatId: BRAND_ID, options: [] },
        { name: 'region', friendlyName: 'Region', description: '', type: 'select', defaultValue: 'Lazio', referenceFormatId: '', options: ['Lazio', 'Umbria'] },
      ],
    }) } as never);
    const { presenter, mocks } = makePresenter({
      requestEditAnotherField: vi.fn(async (label: string) => label === 'Region'),
      requestFieldLabel: vi.fn(async (context: { currentName?: string }) => context.currentName ?? 'Region'),
      requestFieldType: vi.fn(async (context: { currentType?: string }) => context.currentType ?? 'select'),
      requestFieldDefault: vi.fn(async (context: { currentDefault?: string }) => context.currentDefault ?? ''),
    });
    const command = new CommandFormatEdit({} as CredentialsProvider, presenter, loadConfigStub());

    await command.execute('fmt-catalogo', { projectId: PROJECT_ID });

    // The select field was edited with its options prefilled; the reference field, left alone, kept its target.
    expect(mocks.requestFieldSelectOptions).toHaveBeenCalledWith({ currentOptions: ['Lazio', 'Umbria'] });
    expect(sdk.list).not.toHaveBeenCalled();
    expect(sdk.edit).toHaveBeenCalledWith(expect.objectContaining({ formatId: 'fmt-catalogo', fields: [
      { friendlyName: 'Brand', description: '', type: 'reference', defaultValue: '', referenceFormatId: BRAND_ID, options: [] },
      { friendlyName: 'Region', description: '', type: 'select', defaultValue: 'Lazio', referenceFormatId: '', options: ['Lazio', 'Umbria'] },
    ] }));
  });

  it('passes the current target to the target prompt when a reference field is re-authored', async () => {
    const sdk = makeSdk();
    sdk.get.mockReturnValue({ resolve: async () => ok({
      ...PROJECT_FORMATS[0]!, id: 'fmt-catalogo', name: 'Catalogo',
      fields: [{ name: 'brand', friendlyName: 'Brand', description: '', type: 'reference', defaultValue: '', referenceFormatId: TAG_ID, options: [] }],
    }) } as never);
    const { presenter, mocks } = makePresenter({
      requestFieldLabel: vi.fn(async (context: { currentName?: string }) => context.currentName ?? 'Brand'),
    });
    const command = new CommandFormatEdit({} as CredentialsProvider, presenter, loadConfigStub());

    await command.execute('fmt-catalogo', { projectId: PROJECT_ID });

    expect(sdk.list).toHaveBeenCalledTimes(1);
    expect(mocks.requestFieldReferenceFormat).toHaveBeenCalledWith({ formats: FORMAT_CHOICES, currentFormatId: TAG_ID });
  });
});

function loadConfigStub(): ILoadConfig {
  return { execute: async () => new Config(SETTINGS) } as unknown as ILoadConfig;
}
