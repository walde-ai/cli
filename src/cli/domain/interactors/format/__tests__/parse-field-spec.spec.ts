import { describe, it, expect } from 'vitest';
import { UserError } from '@/cli/domain/exceptions';
import {
  ParseFieldSpec,
  deriveFieldName,
  fieldLabelViolation,
  fieldListViolation,
  assertValidFormatDefinition,
  emptyDefaultForType,
  fieldOptionsViolation,
  fieldReferenceFormatViolation,
  MAX_FIELD_FRIENDLY_NAME_LENGTH,
} from '../parse-field-spec';

describe('deriveFieldName (CLI mirror)', () => {
  it('derives the same identifiers as the API contract examples', () => {
    expect(deriveFieldName('Serving Size')).toBe('servingSize');
    expect(deriveFieldName('Cover Image')).toBe('coverImage');
    expect(deriveFieldName('Title')).toBe('title');
    expect(deriveFieldName('HTML title')).toBe('htmlTitle');
    expect(deriveFieldName('Open Graph Image')).toBe('openGraphImage');
    expect(deriveFieldName('Prep-time (minutes)')).toBe('prepTimeMinutes');
    expect(deriveFieldName('  Padded Label  ')).toBe('paddedLabel');
  });

  it('returns null for labels that cannot derive an identifier', () => {
    expect(deriveFieldName('')).toBeNull();
    expect(deriveFieldName('   ')).toBeNull();
    expect(deriveFieldName('!!! ---')).toBeNull();
    expect(deriveFieldName('24 hour prep')).toBeNull();
    expect(deriveFieldName('aaaaaaa bbbbbbb ccccccc ddddddd eeeeeee ffffff')).toBeNull();
  });

  it('treats non-ASCII characters as separators', () => {
    expect(deriveFieldName('Crème brûlée')).toBe('crMeBrLE');
    expect(deriveFieldName('Über Title')).toBe('berTitle');
  });
});

describe('fieldLabelViolation', () => {
  it('accepts a valid label', () => {
    expect(fieldLabelViolation('Serving Size')).toBeNull();
  });

  it('rejects a label that is empty after trimming', () => {
    expect(fieldLabelViolation('   ')).toMatch(/non-empty/);
  });

  it('rejects a label over the length cap', () => {
    expect(fieldLabelViolation('a'.repeat(MAX_FIELD_FRIENDLY_NAME_LENGTH + 1))).toMatch(/at most 60/);
  });

  it('rejects an underivable label, quoting it', () => {
    expect(fieldLabelViolation('24 hour prep')).toMatch(/24 hour prep/);
  });
});

describe('ParseFieldSpec', () => {
  const parser = new ParseFieldSpec();

  it('parses a label with spaces, a type, and a default', () => {
    expect(parser.parse('Serving Size:number:2')).toEqual({
      friendlyName: 'Serving Size',
      description: '',
      type: 'number',
      defaultValue: 2,
      referenceFormatId: '',
      options: [],
    });
  });

  it('applies the type empty default when the default segment is omitted', () => {
    expect(parser.parse('Cover Image:image:')).toEqual({
      friendlyName: 'Cover Image',
      description: '',
      type: 'image',
      defaultValue: '',
      referenceFormatId: '',
      options: [],
    });
    expect(parser.parse('Servings:number')).toEqual({
      friendlyName: 'Servings',
      description: '',
      type: 'number',
      defaultValue: 0,
      referenceFormatId: '',
      options: [],
    });
  });

  it('rejects a one-segment spec because the type is missing', () => {
    expect(() => parser.parse('Serving Size')).toThrow(UserError);
  });

  it('rejects a spec whose value contains a colon, pointing at the interactive flow', () => {
    expect(() => parser.parse('Note:text:a:b')).toThrow(/interactive flow/);
  });

  it('rejects an empty label segment', () => {
    expect(() => parser.parse(':string:x')).toThrow(/label segment is empty/);
  });

  it('rejects a digit-first label at parse time', () => {
    expect(() => parser.parse('24 hour prep:string:x')).toThrow(/24 hour prep/);
  });
});

describe('fieldListViolation', () => {
  it('accepts a list of fields with distinct derived identifiers', () => {
    const fields = [
      { friendlyName: 'Serving Size', description: '', type: 'number' as const, defaultValue: 2, referenceFormatId: '', options: [] },
      { friendlyName: 'Cover Image', description: '', type: 'image' as const, defaultValue: '', referenceFormatId: '', options: [] },
    ];
    expect(fieldListViolation(fields)).toBeNull();
  });

  it('rejects two labels that derive the same identifier, naming it', () => {
    const fields = [
      { friendlyName: 'Serving Size', description: '', type: 'number' as const, defaultValue: 2, referenceFormatId: '', options: [] },
      { friendlyName: 'serving size', description: '', type: 'number' as const, defaultValue: 4, referenceFormatId: '', options: [] },
    ];
    expect(fieldListViolation(fields)).toMatch(/servingSize/);
  });

  it('rejects an empty list', () => {
    expect(fieldListViolation([])).toMatch(/between 1 and 20/);
  });
});

describe('assertValidFormatDefinition', () => {
  it('passes a valid definition', () => {
    expect(() =>
      assertValidFormatDefinition('Recipe', [
        { friendlyName: 'Serving Size', description: '', type: 'number', defaultValue: 4, referenceFormatId: '', options: [] },
      ])
    ).not.toThrow();
  });

  it('throws a UserError naming the first violated rule', () => {
    expect(() =>
      assertValidFormatDefinition('Recipe', [
        { friendlyName: '24 hour prep', description: '', type: 'string', defaultValue: '', referenceFormatId: '', options: [] },
      ])
    ).toThrow(UserError);
  });
});

// The reference and select types in the --field grammar (spec
// issues/2026-12-01-reference-fields): the type segment is either a plain
// token or a parameterized one — `reference=<formatId>`,
// `referenceList=<formatId>`, `select=<option>|<option>|…` — and the default
// segment follows it as before.
describe('ParseFieldSpec — the parameterized type segment', () => {
  const parse = (spec: string) => new ParseFieldSpec().parse(spec);

  it('parses a reference naming its target format, defaulting to none', () => {
    expect(parse('Brand:reference=e5jrdtqzo5as44zrr3s95')).toEqual({
      friendlyName: 'Brand', description: '', type: 'reference', defaultValue: '', referenceFormatId: 'e5jrdtqzo5as44zrr3s95', options: [],
    });
    expect(parse('Brand:reference=e5jrdtqzo5as44zrr3s95:')).toEqual(parse('Brand:reference=e5jrdtqzo5as44zrr3s95'));
  });

  it('parses a reference list naming its target format, defaulting to the empty array', () => {
    expect(parse('Tags:referenceList=e27jr5keuf6eiwzxxe3hy')).toEqual({
      friendlyName: 'Tags', description: '', type: 'referenceList', defaultValue: [], referenceFormatId: 'e27jr5keuf6eiwzxxe3hy', options: [],
    });
    expect(emptyDefaultForType('referenceList')).toEqual([]);
  });

  it('parses a select listing its options, with the default naming one of them or the empty string', () => {
    expect(parse('Region:select=Lazio|Lazio e Umbria|Umbria:Lazio')).toEqual({
      friendlyName: 'Region', description: '', type: 'select', defaultValue: 'Lazio', referenceFormatId: '', options: ['Lazio', 'Lazio e Umbria', 'Umbria'],
    });
    expect(parse('Region:select=Lazio|Umbria')).toEqual({ friendlyName: 'Region', description: '', type: 'select', defaultValue: '', referenceFormatId: '', options: ['Lazio', 'Umbria'] });
    expect(parse('Region:select=Lazio|Umbria:')).toEqual(parse('Region:select=Lazio|Umbria'));
  });

  it('trims the options and the target format id', () => {
    expect(parse('Region:select= Lazio | Umbria ')['options']).toEqual(['Lazio', 'Umbria']);
    expect(parse('Brand:reference= e5jrdtqzo5as44zrr3s95 ')['referenceFormatId']).toBe('e5jrdtqzo5as44zrr3s95');
  });

  it('refuses a reference without a target, and a select without options', () => {
    expect(() => parse('Brand:reference=')).toThrow(/referenceFormatId/);
    expect(() => parse('Tags:referenceList=')).toThrow(/referenceFormatId/);
    expect(() => parse('Region:select=')).toThrow(/options/);
  });

  it('refuses a reference default that is not empty: a reference defaults to none', () => {
    expect(() => parse('Brand:reference=e5jrdtqzo5as44zrr3s95:some-content-id')).toThrow(/defaults to none/);
    expect(() => parse('Tags:referenceList=e27jr5keuf6eiwzxxe3hy:x')).toThrow(/defaults to none/);
  });

  it("refuses a select default outside the options, naming the value and the options", () => {
    expect(() => parse('Region:select=Lazio|Umbria:Toscana')).toThrow(/Toscana/);
    expect(() => parse('Region:select=Lazio|Umbria:Toscana')).toThrow(/Lazio, Umbria/);
  });

  it('refuses an option containing a colon: four segments point at the interactive flow, as colons do today', () => {
    expect(() => parse('Region:select=Lazio:e Umbria|Umbria:')).toThrow(/colon/);
    expect(() => parse('Region:select=Lazio:e Umbria|Umbria:')).toThrow(/interactive flow/);
  });

  it("refuses a target format id containing a pipe, which the grammar cannot express", () => {
    expect(() => parse('Brand:reference=e5jrdtqzo5as44zrr3s95|other')).toThrow(/pipe/);
    expect(() => parse('Brand:reference=e5jrdtqzo5as44zrr3s95|other')).toThrow(/interactive flow/);
  });

  it('refuses duplicate, empty, over-long, and too many options — the API bounds, mirrored', () => {
    expect(() => parse('Region:select=Lazio|Lazio')).toThrow(/unique/);
    expect(() => parse('Region:select=Lazio| |Umbria')).toThrow(/empty/);
    expect(() => parse(`Region:select=${'x'.repeat(61)}`)).toThrow(/60/);
    expect(() => parse(`Region:select=${Array.from({ length: 51 }, (_, i) => `o${i}`).join('|')}`)).toThrow(/50/);
    expect(() => parse(`Region:select=${Array.from({ length: 50 }, (_, i) => `o${i}`).join('|')}`)).not.toThrow();
  });

  it('keeps the plain scalar tokens parsing as before, with the empty pair', () => {
    expect(parse('Title:string:')).toEqual({ friendlyName: 'Title', description: '', type: 'string', defaultValue: '', referenceFormatId: '', options: [] });
    expect(parse('Order:number:0')).toEqual({ friendlyName: 'Order', description: '', type: 'number', defaultValue: 0, referenceFormatId: '', options: [] });
  });
});

describe('fieldReferenceFormatViolation and fieldOptionsViolation', () => {
  const reference = { friendlyName: 'Brand', description: '', type: 'reference' as const, defaultValue: '', referenceFormatId: 'fmt-brand', options: [] as string[] };

  it('accepts a reference naming its target and refuses one without', () => {
    expect(fieldReferenceFormatViolation(reference)).toBeNull();
    expect(fieldReferenceFormatViolation({ ...reference, referenceFormatId: '' })).toMatch(/Brand/);
    expect(fieldReferenceFormatViolation({ ...reference, referenceFormatId: '  ' })).toMatch(/referenceFormatId/);
  });

  it("refuses a non-reference field carrying a target, and a reference field carrying options", () => {
    expect(fieldReferenceFormatViolation({ ...reference, type: 'string' })).toMatch(/cannot carry a referenceFormatId/);
    expect(fieldReferenceFormatViolation({ ...reference, options: ['Lazio'] })).toMatch(/cannot carry options/);
  });

  it('refuses a select without options or with invalid ones, and a non-select field carrying options', () => {
    const select = { ...reference, type: 'select' as const, referenceFormatId: '', options: ['Lazio', 'Umbria'] };
    expect(fieldOptionsViolation(select)).toBeNull();
    expect(fieldOptionsViolation({ ...select, options: [] })).toMatch(/at least one option/);
    expect(fieldOptionsViolation({ ...select, options: ['Lazio', 'Lazio'] })).toMatch(/unique/);
    expect(fieldOptionsViolation({ ...select, options: [''] })).toMatch(/empty/);
    expect(fieldOptionsViolation({ ...select, type: 'string' })).toMatch(/cannot carry options/);
  });

  it('joins assertValidFormatDefinition, refusing before any SDK call', () => {
    expect(() => assertValidFormatDefinition('Catalogo', [reference])).not.toThrow();
    expect(() => assertValidFormatDefinition('Catalogo', [{ ...reference, referenceFormatId: '' }])).toThrow(/referenceFormatId/);
    expect(() => assertValidFormatDefinition('Catalogo', [{ ...reference, type: 'select', referenceFormatId: '' }])).toThrow(/at least one option/);
  });
});
