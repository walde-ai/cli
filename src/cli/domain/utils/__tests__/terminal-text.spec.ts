import { describe, expect, it } from 'vitest';

import { cutText, printableBlock, printableJson, printableText } from '@/cli/domain/utils/terminal-text';

/** Texts that people outside the tenant wrote. A terminal obeys what these tests hold. */

/** Every character that must never reach a terminal: the controls, the line separators, and the marks of direction. */
const OBEYED = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x061c, 0x061c],
  [0x200e, 0x200f],
  [0x2028, 0x202e],
  [0x2066, 0x2069],
].flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, offset) => first + offset));

const LINE_BREAKS = [0x0a, 0x0d];

const visible = (code: number): string => `\\u${code.toString(16).padStart(4, '0')}`;

const ATTACKS: readonly (readonly [string, string, string])[] = [
  ['clears the screen', '\u001b[2J\u001b[H', '\\u001b[2J\\u001b[H'],
  ['writes to the clipboard', '\u001b]52;c;aGVsbG8=\u0007', '\\u001b]52;c;aGVsbG8=\\u0007'],
  ['changes the title of the window', '\u001b]0;root\u001b\\', '\\u001b]0;root\\u001b\\'],
  ['shows a link that leads elsewhere', '\u001b]8;;https://evil.example\u001b\\walde.ai\u001b]8;;\u001b\\', '\\u001b]8;;https://evil.example\\u001b\\walde.ai\\u001b]8;;\\u001b\\'],
  ['uses the sequence of one character', '\u009b2J', '\\u009b2J'],
  ['goes back over what was printed', 'resolved\b\b\b\b\b\b\b\bescalated', `resolved${'\\u0008'.repeat(8)}escalated`],
  ['turns the direction of a file name', 'invoice\u202efdp.exe', 'invoice\\u202efdp.exe'],
];

describe('printableText', () => {
  it.each(OBEYED.filter((code) => !LINE_BREAKS.includes(code)).map((code) => [visible(code), code] as const))('shows %s and does not print it', (shown, code) => {
    expect(printableText(`a${String.fromCharCode(code)}b`)).toBe(`a${shown}b`);
  });

  it.each(ATTACKS)('disarms a text that %s', (_, text, shown) => {
    expect(printableText(text)).toBe(shown);
  });

  it.each([['\n'], ['\r\n'], ['\r']])('makes one space of the line break %j', (lineBreak) => {
    expect(printableText(`first${lineBreak}second`)).toBe('first second');
  });

  it('leaves every other character alone', () => {
    const text = 'Größe 42 · Crème brûlée — 日本語 עברית العربية \u{1f469}\u{200d}\u{1f469}\u{200d}\u{1f467} é "quoted" \\u001b';
    expect(printableText(text)).toBe(text);
  });
});

describe('printableBlock', () => {
  it('keeps the lines, each behind the indent, so that none begins where an event does', () => {
    expect(printableBlock('Called.\r\n11:05:10  Status set to resolved\rBye\n', '    ')).toBe([
      '    Called.',
      '    11:05:10  Status set to resolved',
      '    Bye',
      '    ',
    ].join('\n'));
  });

  it.each(ATTACKS)('disarms a text that %s', (_, text, shown) => {
    expect(printableBlock(`one\n${text}`, '  ')).toBe(`  one\n  ${shown}`);
  });

  it('shows the line separators of Unicode, which are no line break here', () => {
    expect(printableBlock('one\u2028two\u2029three', '')).toBe('one\\u2028two\\u2029three');
  });
});

describe('printableJson', () => {
  it.each(OBEYED.map((code) => [visible(code), code] as const))('escapes %s in keys and values, and parses back to the same value', (_, code) => {
    const character = String.fromCharCode(code);
    const value = { [`key${character}`]: [`a${character}b`, { nested: character }] };
    for (const layout of ['lines', 'one-line'] as const) {
      const printed = printableJson(value, layout);
      expect(printed.replaceAll('\n', '')).not.toContain(character === '\n' ? '\r' : character);
      expect(JSON.parse(printed)).toEqual(value);
    }
  });

  it('prints lines for people, and one line for a program that reads line by line', () => {
    expect(printableJson({ a: [1, null], b: 'x\ny' }, 'lines')).toBe('{\n  "a": [\n    1,\n    null\n  ],\n  "b": "x\\ny"\n}');
    expect(printableJson({ a: [1, null], b: 'x\ny' }, 'one-line')).toBe('{"a":[1,null],"b":"x\\ny"}');
  });

  it('refuses a value that JSON does not have', () => {
    expect(() => printableJson(undefined, 'lines')).toThrow(TypeError);
  });
});

describe('cutText', () => {
  it('leaves a text that fits', () => {
    expect(cutText('Damaged parcel', 14)).toBe('Damaged parcel');
  });

  it('cuts a longer one to the given number of characters, the ellipsis among them', () => {
    expect(cutText('Damaged parcel', 13)).toBe('Damaged parc…');
  });

  it('never cuts through an emoji, a family of them, or a letter with its accent', () => {
    expect(cutText('ab\u{1f44d}cd', 4)).toBe('ab\u{1f44d}…');
    expect(cutText('ab\u{1f469}\u{200d}\u{1f469}\u{200d}\u{1f467}cd', 4)).toBe('ab\u{1f469}\u{200d}\u{1f469}\u{200d}\u{1f467}…');
    expect(cutText('abe\u0301cd', 4)).toBe('abe\u0301…');
  });
});
