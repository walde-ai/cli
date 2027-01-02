/** Warns that a folder looks like the source of a UI and not like its build; nothing for a built folder. */
export function renderSourceFolder(folder: string, sourceMarkers: readonly string[]): string {
  if (sourceMarkers.length === 0) {
    return '';
  }
  return `${folder} holds ${sourceMarkers.join(' and ')}, so it looks like a source folder. Everything in it becomes public on the site. ` +
    'To publish only the build, point "ui.distFolder" in walde.json, or --path, at the built folder.';
}
