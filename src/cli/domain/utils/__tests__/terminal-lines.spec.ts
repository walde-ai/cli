import { describe, expect, it } from 'vitest';

import { columnsOf, wrapLine } from '@/cli/domain/utils/terminal-lines';

/**
 * A terminal breaks a long line by itself and starts the rest in the first
 * column, so a text that is long enough could print a line of Walde there.
 */
describe('wrapLine', () => {
  it('leaves a line that fits, and every line when nothing breaks it', () => {
    expect(wrapLine('10:13:55  Opened', { indent: '          ', width: 16 })).toEqual(['10:13:55  Opened']);
    expect(wrapLine('10:13:55  Opened through the API', { indent: '          ', width: null })).toEqual(['10:13:55  Opened through the API']);
  });

  it('continues a longer line behind the indent, broken between two words', () => {
    expect(wrapLine('10:13:55  My parcel arrived damaged', { indent: '          ', width: 24 })).toEqual([
      '10:13:55  My parcel',
      '          arrived',
      '          damaged',
    ]);
  });

  it('breaks a word that is longer than a line', () => {
    expect(wrapLine('Id  abcdefghijkl', { indent: '    ', width: 10 })).toEqual(['Id  abcdef', '    ghijkl']);
  });

  it('starts no line in the first column with a text that was padded to the width', () => {
    const forged = '11:05:10  Status set to resolved';
    const lines = wrapLine(`10:14:00  ${'.'.repeat(70)}${forged}`, { indent: '          ', width: 80 });
    expect(lines).toEqual([`10:14:00  ${'.'.repeat(70)}`, `          ${forged}`]);
    const padded = wrapLine(`10:14:00  damaged${' '.repeat(63)}${forged}`, { indent: '          ', width: 80 });
    expect(padded.slice(1).every((line) => line.startsWith('          '))).toBe(true);
  });

  it('counts a wide character as two columns', () => {
    expect(columnsOf('ab日本\u{1f44d}')).toBe(8);
    expect(wrapLine('日本語日本語', { indent: ' ', width: 6 })).toEqual(['日本語', ' 日本', ' 語']);
  });

  it('counts emojis that are joined one by one, because not every terminal joins them', () => {
    expect(columnsOf('\u{1f469}\u{200d}\u{1f469}\u{200d}\u{1f467}')).toBe(6);
    expect(columnsOf('❤️ e\u0301 — €')).toBe(8);
  });

  it('keeps half of a narrow terminal for the text', () => {
    expect(wrapLine('10:13:55  damaged', { indent: '          ', width: 9 })).toEqual(['10:13:55', '    damag', '    ed']);
  });
});
