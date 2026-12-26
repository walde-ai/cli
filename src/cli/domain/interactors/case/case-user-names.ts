import type { CasePerson, CaseUser, SiteCasesFuture } from '@walde.ai/sdk';

import type { NameOfCaseUser } from '@/cli/domain/ports/presenters/i-case-presenter';

/**
 * The names of the people in the output. A case holds the ids of Walde users
 * and not their names, so the names are asked for once in a command, and only
 * when there is somebody to name. A user of a pool prints as `<pool>:<user id>`.
 */
export class CaseUserNames {
  private people: ReadonlyMap<string, string> | null = null;

  constructor(private readonly cases: Pick<SiteCasesFuture, 'people'>) {}

  async of(users: readonly CaseUser[]): Promise<NameOfCaseUser> {
    if (this.people === null && users.some(({ scope }) => scope === 'walde')) {
      this.people = await this.load();
    }
    const known = this.people;
    return (user) => (user.scope === 'pool' ? `${user.pool}:${user.userId}` : known?.get(user.userId) ?? user.userId);
  }

  /** Nobody when the names cannot be read: the id is printed then, because the output is still useful without names. */
  private async load(): Promise<ReadonlyMap<string, string>> {
    const people = await this.cases.people().resolve();
    return new Map(people.isErr() ? [] : people.unwrap().map(({ user, name }: CasePerson) => [user.userId, name]));
  }
}
