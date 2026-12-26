import { describe, expect, it } from 'vitest';

import { UserError } from '@/cli/domain/exceptions';

import { nameOfVersion, parseVersionArgument } from '../version-argument';

describe('parseVersionArgument', () => {
  it.each([
    ['create-order@7', { kind: 'task', name: 'create-order', version: 7 }],
    ['task:create-order@7', { kind: 'task', name: 'create-order', version: 7 }],
    ['agent:support@14', { kind: 'agent', name: 'support', version: 14 }],
  ])('reads %s, and names it again', (text, version) => {
    expect(parseVersionArgument(text)).toEqual(version);
    expect(parseVersionArgument(nameOfVersion(parseVersionArgument(text)))).toEqual(version);
  });

  it.each(['create-order', 'create-order@', 'create-order@0', 'create-order@07', 'create-order@latest', '@7', 'workflow:refund@1', 'a@1@2', 'a b@1'])('refuses %j', (text) => {
    expect(() => parseVersionArgument(text)).toThrow(UserError);
  });
});
