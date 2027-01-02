import type { SiteUserSummary } from '@walde.ai/sdk';

import type { IUserPresenter } from '@/cli/domain/ports/presenters/i-user-presenter';
import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';

function formatGroupsFragment(groups: readonly string[]): string {
  if (groups.length === 0) {
    return '(no groups)';
  }
  return `(groups: ${groups.join(', ')})`;
}

/**
 * Pure table formatter for `walde user list`.
 */
export function formatUserListOutput(pool: string, users: readonly SiteUserSummary[]): string {
  if (users.length === 0) {
    return `No users in pool '${pool}'.`;
  }

  const headers = ['EMAIL', 'ID', 'STATUS', 'ENABLED', 'CREATED'];
  const rows = users.map((user) => [
    user.email,
    user.id,
    user.status,
    user.enabled ? 'yes' : 'no',
    user.createdAt,
  ]);
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => row[index].length)),
  );
  const formatRow = (cells: readonly string[]): string =>
    `  ${cells
      .map((cell, index) => (index === cells.length - 1 ? cell : cell.padEnd(widths[index])))
      .join('  ')}`;

  const lines = [`Pool: ${pool}`, formatRow(headers)];
  for (const row of rows) {
    lines.push(formatRow(row));
  }
  return lines.join('\n');
}

/**
 * V1 terminal presenter for the `walde user` command group.
 */
export class UserPresenterV1 implements IUserPresenter {
  constructor(private readonly prompt: IPromptComponent) {}

  presentInvitedUser(params: {
    readonly email: string;
    readonly pool: string;
    readonly groups: readonly string[];
    readonly local: boolean;
    readonly localLines: readonly string[];
  }): void {
    const groupsText = formatGroupsFragment(params.groups);
    if (params.local) {
      console.log(`Invited local user ${params.email} in pool '${params.pool}' ${groupsText}`);
      for (const line of params.localLines) {
        console.log(line);
      }
      return;
    }
    console.log(
      `Invited user ${params.email} in pool '${params.pool}' ${groupsText}. Temporary password emailed.`,
    );
  }

  presentUserList(params: {
    readonly pool: string;
    readonly users: readonly SiteUserSummary[];
  }): void {
    console.log(formatUserListOutput(params.pool, params.users));
  }

  presentGroupAdded(params: {
    readonly user: string;
    readonly group: string;
    readonly pool: string;
  }): void {
    console.log(`Added ${params.user} to group '${params.group}' in pool '${params.pool}'.`);
  }

  presentGroupRemoved(params: {
    readonly user: string;
    readonly group: string;
    readonly pool: string;
  }): void {
    console.log(`Removed ${params.user} from group '${params.group}' in pool '${params.pool}'.`);
  }

  presentUserUpdated(params: { readonly user: string; readonly pool: string }): void {
    console.log(`Updated ${params.user} in pool '${params.pool}'.`);
  }

  presentUserDisabled(params: { readonly user: string; readonly pool: string }): void {
    console.log(`Disabled ${params.user} in pool '${params.pool}'.`);
  }

  presentUserEnabled(params: { readonly user: string; readonly pool: string }): void {
    console.log(`Enabled ${params.user} in pool '${params.pool}'.`);
  }

  presentPasswordReset(params: {
    readonly user: string;
    readonly pool: string;
    readonly local: boolean;
    readonly localLines: readonly string[];
  }): void {
    if (params.local) {
      for (const line of params.localLines) {
        console.log(line);
      }
      return;
    }
    console.log(`Sent a password reset code to ${params.user} in pool '${params.pool}'.`);
  }

  async confirmDelete(params: { readonly user: string; readonly pool: string }): Promise<boolean> {
    return await this.prompt.confirm(
      `Are you sure you want to delete user ${params.user} from pool '${params.pool}'? This cannot be undone.`,
      false,
      { skipFlag: '--confirm' },
    );
  }

  presentDeleteCancelled(): void {
    console.log('Deletion cancelled.');
  }

  presentUserDeleted(params: { readonly user: string; readonly pool: string }): void {
    console.log(`Deleted user ${params.user} from pool '${params.pool}'.`);
  }
}
