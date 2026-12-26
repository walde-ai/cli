import { describe, expect, it } from 'vitest';

import { shellCommand } from '@/cli/domain/utils/shell-command';

describe('shellCommand', () => {
  it('leaves plain arguments alone', () => {
    expect(shellCommand(['walde', 'case', 'list', '--tag', 'order=7731', '--category', 'orders/new'])).toBe('walde case list --tag order=7731 --category orders/new');
  });

  // Compared as text and never handed to a shell: a mistake in the quotes must not run anything.
  it.each([
    ['', "''"],
    ['two words', "'two words'"],
    ['$(echo x)', "'$(echo x)'"],
    ['`echo x`', "'`echo x`'"],
    ['a;b&c|d>e', "'a;b&c|d>e'"],
    ['"quoted" \\ *', "'\"quoted\" \\ *'"],
    ["it's", "'it'\\''s'"],
    ["'; echo x #", "''\\''; echo x #'"],
    ['~', "'~'"],
    ['line\nbreak', "'line\nbreak'"],
  ])('quotes %j', (argument, quoted) => {
    expect(shellCommand(['walde', argument])).toBe(`walde ${quoted}`);
  });
});
