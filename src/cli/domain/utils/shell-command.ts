/** Characters that no shell gives a meaning, so an argument of these needs no quotes. */
const PLAIN = /^[A-Za-z0-9_@%+:,./=-]+$/;

/** A command to copy into a shell. An argument with any other character is quoted, so it arrives as it is and runs nothing. */
export function shellCommand(parts: readonly string[]): string {
  return parts.map((part) => (PLAIN.test(part) ? part : `'${part.replaceAll("'", "'\\''")}'`)).join(' ');
}
