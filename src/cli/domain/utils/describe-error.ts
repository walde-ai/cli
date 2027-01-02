/**
 * Renders an error for the terminal with the chain of its causes, so a
 * wrapper such as "Failed to request UI upload credentials" also names what
 * the API answered (an unknown site, a missing permission). A cause without a
 * message shows its code, such as ECONNREFUSED.
 */
export function describeError(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current !== undefined && current !== null && depth < 5; depth++) {
    const message = current instanceof Error ? current.message || String((current as { code?: unknown }).code ?? '') : String(current);
    if (message.length > 0 && !parts.includes(message)) {
      parts.push(message);
    }
    current = current instanceof Error ? (current as Error & { cause?: unknown }).cause : undefined;
  }
  return parts.length > 0 ? parts.join(': ') : 'Unknown error';
}
