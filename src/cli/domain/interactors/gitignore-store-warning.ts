/**
 * The warning `walde dev` prints when git would see a project's local store
 * data: `dev/cloud/.walde/` holds one file per document under `walde dev`,
 * and nothing of it belongs in a repository.
 */
export const LOCAL_STORE_GITIGNORE_WARNING =
  "dev/cloud/.walde/ is not ignored by git; add '.walde/' to .gitignore so local stores, user pools and cases are never committed.";

/** The two lines a `.gitignore` may carry for the local store data to be ignored. */
const IGNORING_LINES: readonly string[] = ['.walde/', 'dev/cloud/.walde/'];

/**
 * The warning to print for a workspace's `.gitignore`, or null when a line
 * of it ignores the local store data. A pure function of the file's content:
 * `null` content means the workspace has no `.gitignore` at all, which
 * ignores nothing. A line reads as ignoring when, trimmed and without a
 * leading slash, it is `.walde/` or `dev/cloud/.walde/`.
 */
export function gitignoreStoreWarning(gitignore: string | null): string | null {
  if (gitignore === null) {
    return LOCAL_STORE_GITIGNORE_WARNING;
  }

  const ignoring = gitignore
    .split(/\r?\n/)
    .map((line): string => line.trim().replace(/^\//, ''))
    .some((line): boolean => IGNORING_LINES.includes(line));

  return ignoring ? null : LOCAL_STORE_GITIGNORE_WARNING;
}
