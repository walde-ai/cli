import { charactersOf } from './terminal-text';

/** Takes no column of its own: marks above and below a letter, and what joins two emojis. */
const NO_COLUMN = /[\p{Mn}\p{Me}\u200b-\u200d]/u;

/** Takes one column although it is above the letters of Europe and the Near East: their rarer letters, punctuation, currencies, arrows and symbols. */
const ONE_COLUMN = /[\u0000-\u10ff\u1e00-\u2e7f]/;

const DRAWN_AS_EMOJI = /\p{Emoji_Presentation}/u;

/**
 * How many columns of a terminal a text takes. Terminals disagree about some
 * scripts and about emojis that are joined, and there it counts too many and
 * never too few, so a line that fits here fits in the terminal.
 */
export function columnsOf(text: string): number {
  let columns = 0;
  for (const point of text) {
    if (point === '\ufe0f') {
      // Turns a symbol into an emoji, which is as wide as two.
      columns += 1;
    } else if (NO_COLUMN.test(point)) {
      columns += 0;
    } else if (ONE_COLUMN.test(point) && !DRAWN_AS_EMOJI.test(point)) {
      columns += 1;
    } else {
      columns += 2;
    }
  }
  return columns;
}

export interface TerminalLineLayout {
  /** What the lines after the first start with. */
  readonly indent: string;
  /** The columns of the terminal, or null when the output goes to no terminal. */
  readonly width: number | null;
}

/**
 * Breaks a line that is longer than the terminal, and starts the rest behind
 * the indent. The terminal would start it in the first column, where a text
 * of the right length could pass for a line of Walde. Expects a printable text.
 */
export function wrapLine(line: string, { indent, width }: TerminalLineLayout): readonly string[] {
  if (width === null || columnsOf(line) <= width) {
    return [line];
  }
  const start = indent.slice(0, Math.floor(width / 2));
  const lines: string[] = [];
  let current = '';
  /** Where the text after the last space begins, or null when the line has no space behind the indent. */
  let wordAt: number | null = null;
  for (const character of charactersOf(line)) {
    if (columnsOf(current) + columnsOf(character) > width) {
      const rest = character === ' ' || wordAt === null ? '' : current.slice(wordAt);
      lines.push(current.slice(0, current.length - rest.length).trimEnd());
      current = `${start}${rest}`;
      wordAt = null;
      if (character === ' ') {
        continue;
      }
    }
    current += character;
    if (character === ' ' && columnsOf(current) > start.length + 1) {
      wordAt = current.length;
    }
  }
  return [...lines, current];
}
