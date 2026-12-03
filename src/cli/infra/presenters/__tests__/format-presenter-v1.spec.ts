import { describe, it, expect, vi, afterEach } from 'vitest';

import { FormatPresenterV1 } from '@/cli/infra/presenters/format-presenter-v1';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { FormatCreatedView } from '@/cli/domain/ports/presenters/i-format-presenter';

/**
 * The format presenter's reference and select surface (spec
 * issues/2026-12-01-reference-fields): the three type labels, the target
 * format prompt over the project's formats plus the native post, the options
 * prompt one option at a time, the created listing's type column, and the
 * closing hint naming `walde content push-custom`.
 */

const FORMATS = [
  { id: 'e5jrdtqzo5as44zrr3s95', name: 'Brand' },
  { id: 'e27jr5keuf6eiwzxxe3hy', name: 'Catalogo' },
];

type PromptMocks = { [K in keyof IPromptComponent]: ReturnType<typeof vi.fn<IPromptComponent[K]>> };

function makePresenter(promptOverrides: Partial<PromptMocks> = {}): { presenter: FormatPresenterV1; prompt: PromptMocks } {
  const prompt: PromptMocks = {
    text: vi.fn<IPromptComponent['text']>().mockResolvedValue(''),
    password: vi.fn<IPromptComponent['password']>().mockResolvedValue(''),
    select: vi.fn<IPromptComponent['select']>().mockImplementation(async (_message, choices) => choices[0]!.value),
    confirm: vi.fn<IPromptComponent['confirm']>().mockResolvedValue(false),
    ...promptOverrides,
  };
  const presenter = new FormatPresenterV1(
    { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() },
    prompt,
    DefaultPresenterConfig
  );
  return { presenter, prompt };
}

describe('FormatPresenterV1 — the type labels', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('offers the ten types, the three new ones labelled', async () => {
    const { presenter, prompt } = makePresenter();

    await presenter.requestFieldType({});

    const choices = prompt.select.mock.calls[0]![1];
    expect(choices.map((choice: { value: string }) => choice.value)).toEqual([
      'string', 'text', 'markdown', 'date', 'number', 'image', 'file', 'select', 'reference', 'referenceList',
    ]);
    expect(choices.find((choice) => choice.value === 'select')!.name).toContain('Select');
    expect(choices.find((choice) => choice.value === 'reference')!.name).toContain('Reference -');
    expect(choices.find((choice) => choice.value === 'referenceList')!.name).toContain('Reference list');
  });
});

describe('FormatPresenterV1 — the target format prompt', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('offers the project formats as <name> (<id>) plus the native post, and answers the chosen id', async () => {
    const { presenter, prompt } = makePresenter({ select: vi.fn<IPromptComponent['select']>().mockResolvedValue('native:post:v01') });

    const answer = await presenter.requestFieldReferenceFormat({ formats: FORMATS });

    expect(answer).toBe('native:post:v01');
    const [message, choices] = prompt.select.mock.calls[0]!;
    expect(message).toContain('Target format');
    expect(choices).toEqual([
      { name: 'Brand (e5jrdtqzo5as44zrr3s95)', value: 'e5jrdtqzo5as44zrr3s95' },
      { name: 'Catalogo (e27jr5keuf6eiwzxxe3hy)', value: 'e27jr5keuf6eiwzxxe3hy' },
      { name: 'Post (native:post:v01)', value: 'native:post:v01' },
    ]);
  });

  it('names the current target in the edit flow', async () => {
    const { presenter, prompt } = makePresenter();

    await presenter.requestFieldReferenceFormat({ formats: FORMATS, currentFormatId: FORMATS[0]!.id });

    expect(prompt.select.mock.calls[0]![0]).toContain('(current: e5jrdtqzo5as44zrr3s95)');
  });
});

describe('FormatPresenterV1 — the options prompt', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prompts one option at a time until an empty answer, trimming each', async () => {
    const answers = ['Lazio', '  Lazio e Umbria  ', 'Umbria', ''];
    const { presenter, prompt } = makePresenter({ text: vi.fn<IPromptComponent['text']>().mockImplementation(async () => answers.shift()!) });

    const options = await presenter.requestFieldSelectOptions({});

    expect(options).toEqual(['Lazio', 'Lazio e Umbria', 'Umbria']);
    expect(prompt.text).toHaveBeenCalledTimes(4);
    expect(prompt.text.mock.calls.map(([message]) => message)).toEqual([
      'Option (empty to finish):',
      'Option (empty to finish):',
      'Option (empty to finish):',
      'Option (empty to finish):',
    ]);
  });

  it('prefills each existing option in the edit flow: an empty answer keeps it, a new one replaces it', async () => {
    const answers = ['', 'Lazio e Umbria', ''];
    const { presenter, prompt } = makePresenter({ text: vi.fn<IPromptComponent['text']>().mockImplementation(async () => answers.shift()!) });

    const options = await presenter.requestFieldSelectOptions({ currentOptions: ['Lazio', 'Umbria'] });

    expect(options).toEqual(['Lazio', 'Lazio e Umbria']);
    expect(prompt.text.mock.calls.map(([message]) => message)).toEqual([
      'Option (Lazio):',
      'Option (Umbria):',
      'Option (empty to finish):',
    ]);
  });

  it('answers nothing for no options', async () => {
    const { presenter } = makePresenter();
    expect(await presenter.requestFieldSelectOptions({})).toEqual([]);
  });
});

describe('FormatPresenterV1 — the created listing', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders reference → <formatId> and select (<n> options) in the type column, then the hint naming push-custom', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { presenter } = makePresenter();
    const view: FormatCreatedView = {
      name: 'Catalogo',
      formatId: 'e27jr5keuf6eiwzxxe3hy',
      fields: [
        { friendlyName: 'Brand', type: 'reference', identifier: 'brand', referenceFormatId: 'e5jrdtqzo5as44zrr3s95', options: [] },
        { friendlyName: 'Tags', type: 'referenceList', identifier: 'tags', referenceFormatId: 'e5jrdtqzo5as44zrr3s95', options: [] },
        { friendlyName: 'Title', type: 'string', identifier: 'title', referenceFormatId: '', options: [] },
        { friendlyName: 'Region', type: 'select', identifier: 'region', referenceFormatId: '', options: ['Lazio', 'Lazio e Umbria', 'Umbria'] },
      ],
    };

    presenter.presentFormatCreated(view);

    const lines = log.mock.calls.map(([line]) => String(line));
    expect(lines[1]).toContain('✓ Format created: Catalogo (e27jr5keuf6eiwzxxe3hy)');
    expect(lines[2]).toContain('Brand');
    expect(lines[2]).toContain('reference → e5jrdtqzo5as44zrr3s95');
    expect(lines[2]).toContain('identifier: brand');
    expect(lines[3]).toContain('referenceList → e5jrdtqzo5as44zrr3s95');
    expect(lines[3]).toContain('identifier: tags');
    expect(lines[4]).toContain('string');
    expect(lines[4]).toContain('identifier: title');
    expect(lines[5]).toContain('select (3 options)');
    expect(lines[5]).toContain('identifier: region');
    expect(lines[lines.length - 1]).toContain('walde content push-custom');
  });

  it('renders the updated listing without the hint', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { presenter } = makePresenter();

    presenter.presentFormatEdited({
      name: 'Catalogo', formatId: 'e27jr5keuf6eiwzxxe3hy',
      fields: [{ friendlyName: 'Title', type: 'string', identifier: 'title', referenceFormatId: '', options: [] }],
    });

    const lines = log.mock.calls.map(([line]) => String(line));
    expect(lines.some((line) => line.includes('✓ Format updated'))).toBe(true);
    expect(lines.some((line) => line.includes('push-custom'))).toBe(false);
  });
});
