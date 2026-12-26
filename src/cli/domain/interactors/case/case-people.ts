import type { CaseAssignee, CaseAuthor, CaseUser, WaldeCaseEvent } from '@walde.ai/sdk';

/** Whom an author names by an id alone. A person who writes comes with a name. */
export function usersOfAuthor(author: CaseAuthor): readonly CaseUser[] {
  return author.kind === 'cloud-api' && author.onBehalfOf !== null ? [author.onBehalfOf] : [];
}

/** Whom an event names by an id alone. */
export function usersOfEvent({ type, author, payload }: WaldeCaseEvent): readonly CaseUser[] {
  const assignee = type === 'AssigneeSet' ? (payload.assignee as CaseAssignee | undefined) : undefined;
  return [...usersOfAuthor(author), ...(assignee?.kind === 'user' ? [assignee.user] : [])];
}
