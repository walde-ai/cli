import { describe, expect, it } from 'vitest';

import { inOrderOfPlace, nameOfAttempt, parseAttemptOption, selectAttempt } from '@/cli/domain/entities/case/select-attempt';

const attemptsOf = (...names: string[]) => names.map((name) => {
  const [entry, iteration, attempt] = name.split('.').map(Number);
  return { entry, iteration, attempt };
});

const chosen = (names: string[], option?: string): string | null => {
  const attempt = selectAttempt(inOrderOfPlace(attemptsOf(...names)), parseAttemptOption(option));
  return attempt === null ? null : nameOfAttempt(attempt);
};

describe('selectAttempt', () => {
  it('takes the last attempt when none is named', () => {
    expect(chosen(['7.0.1', '7.0.2'])).toBe('7.0.2');
  });

  it('takes a number as an attempt of the last visit and item', () => {
    expect(chosen(['7.0.1', '7.0.2'], '1')).toBe('7.0.1');
    expect(chosen(['7.0.1', '7.0.2', '12.0.1'], '1')).toBe('12.0.1');
    expect(chosen(['7.0.1', '7.0.2', '12.0.1'], '2')).toBeNull();
    expect(chosen(['7.0.1', '7.1.1', '7.1.2', '7.0.2'], '1')).toBe('7.1.1');
  });

  it('finds an earlier visit and one item of a list by the exact name', () => {
    expect(chosen(['7.0.1', '7.0.2', '12.0.1'], '7.0.2')).toBe('7.0.2');
    expect(chosen(['7.0.1', '7.1.1'], '7.0.1')).toBe('7.0.1');
    expect(chosen(['7.0.1'], '7.0.3')).toBeNull();
  });

  it('sorts by number and not as text', () => {
    expect(chosen(['12.0.1', '7.0.1', '7.0.10', '7.0.9'])).toBe('12.0.1');
    expect(chosen(['7.0.1', '7.0.10', '7.0.9'])).toBe('7.0.10');
  });

  it('finds nothing among no attempts', () => {
    expect(chosen([])).toBeNull();
  });

  it.each([[''], ['last'], ['7.0'], ['7.0.1.2'], ['-1'], ['1.5'], ['7..1']])('refuses %j', (option) => {
    expect(() => parseAttemptOption(option)).toThrow('--attempt must be a number, such as 2, or <visit>.<item>.<attempt>, such as 7.0.2.');
  });
});
