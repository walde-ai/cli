import { columnsOf } from '@/cli/domain/utils/terminal-lines';
import { printableText } from '@/cli/domain/utils/terminal-text';

/** What stands between two columns. */
const GAP = '  ';

/**
 * A table without borders, as lines: the head and then the rows. Its cells can
 * hold any text. The width of a column is counted in columns of the terminal,
 * so an emoji in a title does not move the cells behind it.
 */
export function tableLines(head: readonly string[], rows: readonly (readonly string[])[]): readonly string[] {
  const cells = [head, ...rows].map((row) => row.map(printableText));
  const widths = head.map((_, column) => Math.max(...cells.map((row) => columnsOf(row[column]))));
  return cells.map((row) => row.map((cell, column) => `${cell}${' '.repeat(widths[column] - columnsOf(cell))}`).join(GAP).trimEnd());
}
