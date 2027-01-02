/**
 * Names every entry of the built folder that a push leaves out, because it is
 * never published.
 *
 * @param border - What no link may leave: `the workspace`, or `the pushed
 *   folder` when the push knows no workspace
 */
export function renderLeftOut(paths: readonly string[], border: 'the workspace' | 'the pushed folder'): string {
  return `Left out of the upload, because these names, and links that lead to such a name or out of ${border}, are never published: ${paths.join(', ')}`;
}
