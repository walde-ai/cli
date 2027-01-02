import { describe, expect, it } from 'vitest';

import { accountPermissionsOf, alsoGiven, alsoTaken, projectPermissionsOf } from '@/cli/domain/entities/permission-list';

describe('a list of permissions', () => {
  it('stands for the named permissions, each once, with every permission of a resource for its wildcard', () => {
    expect(projectPermissionsOf('post:*, brief:comment ,post:read,')).toEqual(['post:read', 'post:create', 'post:update', 'post:delete', 'post:restore', 'brief:comment']);
    expect(accountPermissionsOf('invoice:*')).toEqual(['invoice:read', 'invoice:pay']);
    expect(accountPermissionsOf('')).toEqual([]);
  });

  it('leaves a name that it does not know to the platform, and names the resources that a wildcard can have', () => {
    expect(projectPermissionsOf('post:write')).toEqual(['post:write']);
    expect(() => projectPermissionsOf('invoice:*')).toThrow('Unknown resource "invoice". The resources of a project are post, format, asset,');
    expect(() => accountPermissionsOf('post:*')).toThrow('Unknown resource "post". The resources of the account are member, project,');
  });
});

describe('what a change gives and takes beside the named permissions', () => {
  it('names what the given ones need, also through another one, and nothing that was there before', () => {
    expect(alsoGiven({ named: ['agent:run'], before: [], after: ['brief:read', 'agent:run', 'code:read'] })).toEqual([{ because: ['agent:run'], permissions: ['brief:read', 'code:read'] }]);
    expect(alsoGiven({ named: ['run:start'], before: ['run:read'], after: ['case:read', 'run:read', 'run:start'] })).toEqual([{ because: ['run:start'], permissions: ['case:read'] }]);
    expect(alsoGiven({ named: ['brief:comment', 'brief:update', 'post:update'], before: [], after: ['post:read', 'post:update', 'brief:read', 'brief:update', 'brief:comment'] })).toEqual([
      { because: ['post:update'], permissions: ['post:read'] },
      { because: ['brief:comment', 'brief:update'], permissions: ['brief:read'] },
    ]);
  });

  it('names what needed the taken ones, and gives no reason that it does not know', () => {
    expect(alsoTaken({ named: ['estimate:read', 'asset:write'], before: ['asset:write', 'estimate:read', 'estimate:comment', 'post:read'], after: ['post:read'] }))
      .toEqual([{ because: ['estimate:read'], permissions: ['estimate:comment'] }]);
    expect(alsoGiven({ named: ['newer:write'], before: [], after: ['newer:read', 'newer:write'] })).toEqual([{ because: [], permissions: ['newer:read'] }]);
  });
});
