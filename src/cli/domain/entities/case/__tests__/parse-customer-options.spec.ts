import { describe, expect, it } from 'vitest';

import { parseCustomer, type CustomerOptions } from '@/cli/domain/entities/case/parse-customer-options';

describe('parseCustomer', () => {
  it('takes an identifier as it is, and a user of a pool', () => {
    expect(parseCustomer({ identifier: ' Anna@example.com' })).toEqual({ external: ' Anna@example.com' });
    expect(parseCustomer({ user: 'customers:u-1' })).toEqual({ scope: 'pool', pool: 'customers', userId: 'u-1' });
  });

  it.each<[CustomerOptions, string]>([
    [{}, 'Give an identifier or --user <pool>:<user id>.'],
    [{ identifier: '' }, 'Give an identifier or --user <pool>:<user id>.'],
    [{ identifier: 'anna@example.com', user: 'customers:u-1' }, 'Give an identifier or --user, not both.'],
    [{ user: 'u-1' }, '--user must be <pool>:<user id>.'],
    [{ user: 'me' }, '--user must be <pool>:<user id>.'],
    [{ user: 'Customers:u-1' }, '--user must be <pool>:<user id>.'],
  ])('refuses %j', (options, message) => {
    expect(() => parseCustomer(options)).toThrow(message);
  });
});
