/**
 * One thing the platform says about the containers of the account, as a push
 * prints it under its deploy line: `Containers: this account can run 6 vCPU …`.
 */
export function renderContainerWarning(warning: string): string {
  return `Containers: ${warning.charAt(0).toLowerCase()}${warning.slice(1)}`;
}
