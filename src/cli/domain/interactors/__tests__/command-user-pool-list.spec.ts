import { describe, expect, it } from 'vitest';

import type { SiteUserPool } from '@walde.ai/sdk';
import {
  CommandUserPoolList,
  formatUserPoolListOutput,
} from '@/cli/domain/interactors/command-user-pool-list';

const SAMPLE_POOL: SiteUserPool = {
  name: 'users',
  default: true,
  selfSignUp: true,
  groups: [
    { name: 'admin', terminationProtection: true },
    { name: 'editor', terminationProtection: true },
    { name: 'legacy', terminationProtection: false },
  ],
  attributes: [{ name: 'plan', type: 'string', required: false }],
  passwordPolicy: {
    minimumLength: 8,
    requireUppercase: true,
    requireLowercase: true,
    requireNumbers: true,
    requireSymbols: false,
  },
  mfa: 'off',
  terminationProtection: true,
};

describe('formatUserPoolListOutput', () => {
  it('renders empty state with site header and indented message', () => {
    expect(formatUserPoolListOutput('Site: my-site (prod)', [])).toBe(
      'Site: my-site (prod)\n  No user pools.',
    );
  });

  it('renders columns NAME, DEFAULT, SELF SIGN-UP, GROUPS, PROTECTION aligned', () => {
    expect(formatUserPoolListOutput('Site: my-site (prod)', [SAMPLE_POOL])).toBe(
      [
        'Site: my-site (prod)',
        '  NAME   DEFAULT  SELF SIGN-UP  GROUPS                 PROTECTION',
        '  users  yes      enabled       admin, editor, legacy  enabled',
      ].join('\n'),
    );
  });
});

describe('CommandUserPoolList validation', () => {
  it('refuses combining --local with --target or --site-id', async () => {
    const command = new CommandUserPoolList({} as never, {} as never, {} as never, {} as never);
    await expect(command.execute({ local: true, target: 'prod' })).rejects.toThrow(/--local/);
    await expect(command.execute({ local: true, siteId: 'site-1' })).rejects.toThrow(/--local/);
  });
});
