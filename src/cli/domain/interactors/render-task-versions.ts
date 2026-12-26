/** The most versions one line names. */
const VERSIONS_PER_LINE = 10;

/** The line that names the versions after what it says of them; no line for no version. */
function line(says: string, versions: readonly string[]): string[] {
  if (versions.length === 0) {
    return [];
  }
  const named = versions.slice(0, VERSIONS_PER_LINE).join(', ');
  const more = versions.length - VERSIONS_PER_LINE;
  return [`${says} ${named}${more > 0 ? ` and ${more} more` : ''}`];
}

/** The line of a push on the workflows it gave a new version; nothing when no workflow changed. */
export function renderPublishedWorkflows(publishedWorkflows: readonly string[]): readonly string[] {
  return line('Published', publishedWorkflows);
}

/**
 * The lines of a push on the versions of tasks: those the deploy gave the
 * tasks its workflows use, and the earlier ones the site keeps. Nothing for a
 * list without entries, so nothing for a project without workflows.
 */
export function renderTaskVersions(deploy: {
  readonly publishedTaskVersions: readonly string[];
  readonly keptTaskVersions: readonly string[];
}): readonly string[] {
  return [
    ...line('New task versions:', deploy.publishedTaskVersions),
    ...line('Kept for workflows and running cases:', deploy.keptTaskVersions),
  ];
}
