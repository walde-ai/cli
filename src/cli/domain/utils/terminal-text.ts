/**
 * Texts that somebody outside the tenant can have written, made safe to
 * print. A terminal obeys control characters: they clear the screen, rewrite
 * earlier lines, change the title of the window, or write to the clipboard.
 * They are shown and not removed, so the reader sees that something was there.
 */

/** What a terminal obeys: the controls, the line separators of Unicode, and the characters that turn the direction of a text. */
const OBEYED = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;

/** The same without the characters below U+0020: JSON escapes those in a text, and between its values it has only its own line breaks. */
const OBEYED_IN_JSON = /[\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g;

const LINE_BREAK = /\r\n|\n|\r/;

const CHARACTERS = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** The visible form of a character, as JSON writes it: `\u001b`. */
function visibleForm(character: string): string {
  return `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`;
}

/** A text for one line: a line break becomes a space, and every other character that a terminal obeys its visible form. */
export function printableText(text: string): string {
  return text.split(LINE_BREAK).join(' ').replace(OBEYED, visibleForm);
}

/** A text that keeps its line breaks. Each line starts with the indent, so none can pass for a line of Walde. */
export function printableBlock(text: string, indent: string): string {
  return text.split(LINE_BREAK).map((line) => `${indent}${line.replace(OBEYED, visibleForm)}`).join('\n');
}

/** A value as JSON that holds no character a terminal obeys, and that parses back to the same value. */
export function printableJson(value: unknown, layout: 'lines' | 'one-line'): string {
  const json = layout === 'lines' ? JSON.stringify(value, null, 2) : JSON.stringify(value);
  if (json === undefined) {
    throw new TypeError(`JSON has no form for a value of the type ${typeof value}.`);
  }
  return json.replace(OBEYED_IN_JSON, visibleForm);
}

/** The characters as a reader counts them: an emoji of several code points is one, and so is a letter with its accent. */
export function charactersOf(text: string): readonly string[] {
  return Array.from(CHARACTERS.segment(text), ({ segment }) => segment);
}

/** The text cut to at most `most` characters, the last of them `…` when something is missing. */
export function cutText(text: string, most: number): string {
  const characters = charactersOf(text);
  return characters.length <= most ? text : `${characters.slice(0, most - 1).join('')}…`;
}
