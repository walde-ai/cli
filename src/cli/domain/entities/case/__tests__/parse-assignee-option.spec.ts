import { describe, expect, it } from 'vitest';

import { parseAssigneeOption } from '@/cli/domain/entities/case/parse-assignee-option';

describe('parseAssigneeOption', () => {
  it('reads me, a Walde user, and a user of a pool', () => {
    expect(parseAssigneeOption('me')).toBe('me');
    expect(parseAssigneeOption('a3f1c2d4-0000-4000-8000-1234567890ab')).toEqual({ scope: 'walde', userId: 'a3f1c2d4-0000-4000-8000-1234567890ab' });
    expect(parseAssigneeOption('customers:u-1')).toEqual({ scope: 'pool', pool: 'customers', userId: 'u-1' });
  });

  it.each([[''], [':u-1'], ['customers:'], ['customers:u:1'], ['Customers:u-1'], ['anna@example.com'], ['Giulia Rossi']])('refuses %j', (value) => {
    expect(() => parseAssigneeOption(value)).toThrow('--assignee must be me, a user id, or <pool>:<user id>.');
  });
});
