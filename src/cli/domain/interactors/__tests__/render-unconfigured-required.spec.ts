import { describe, expect, it } from 'vitest';

import { renderNewRequired, renderUnconfiguredRequired } from '@/cli/domain/interactors/render-unconfigured-required';

describe('renderUnconfiguredRequired (#1942)', () => {
  it('prints nothing when every required entry has a value', () => {
    expect(renderUnconfiguredRequired([])).toBe('');
  });

  it('names one entry in the singular, and appends the hint to the set command', () => {
    expect(renderUnconfiguredRequired([{ name: 'ECB_DATA_API_URL', kind: 'variable', usedBy: ['get-rates'] }], ' --site-id site-1')).toBe([
      '1 required entry has no value; the tasks that need it answer "Task misconfigured" until it is set:',
      '  ECB_DATA_API_URL  variable  get-rates',
      'Set each with: walde env set <name> --site-id site-1',
    ].join('\n'));
  });

  it('names a connector once for the entries of its tools (#2024)', () => {
    expect(renderUnconfiguredRequired([{ name: 'STRIPE_SECRET_KEY', kind: 'secret', usedBy: ['connector:stripe'] }])).toBe([
      '1 required entry has no value; the tasks that need it answer "Task misconfigured" until it is set:',
      '  STRIPE_SECRET_KEY  secret  connector stripe',
      'Set each with: walde env set <name>',
    ].join('\n'));
  });

  it('names the first five users of an entry and counts the rest', () => {
    const usedBy = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    expect(renderUnconfiguredRequired([{ name: 'TOKEN', kind: 'secret', usedBy }]).split('\n')[1]).toBe('  TOKEN  secret  a, b, c, d, e and 2 more');
  });
});

describe('renderNewRequired (#1953)', () => {
  it('prints nothing when the push declares no new required entry', () => {
    expect(renderNewRequired([])).toBe('');
  });

  it('names the new entries in the plural, with their tasks, and when they can be set', () => {
    expect(renderNewRequired([
      { name: 'ECB_REFERENCE_RATES_URL', kind: 'variable', usedBy: ['get-rates'] },
      { name: 'FX_TOKEN', kind: 'secret', usedBy: ['get-plan', 'get-rates'] },
    ], ' --site-id site-1')).toBe([
      'This push declares 2 required entries the site does not declare yet; unless an earlier deploy left a value, the tasks that need them answer "Task misconfigured" from the end of this deploy until they are set:',
      '  ECB_REFERENCE_RATES_URL  variable  get-rates',
      '  FX_TOKEN                 secret    get-plan, get-rates',
      'Set each once the deploy has declared it (while it runs or after it) with: walde env set <name> --site-id site-1',
    ].join('\n'));
  });
});
