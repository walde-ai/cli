import { describe, expect, it } from 'vitest';

import {
  parseCaseLimitOption,
  parseChannelOption,
  parseCommentKindOption,
  parseNewStatus,
  parseResolutionOption,
  parseStatusFilter,
} from '@/cli/domain/entities/case/case-options';

describe('the options of walde case', () => {
  it('reads the values that each option has', () => {
    expect(parseStatusFilter('resolved')).toBe('resolved');
    expect(parseChannelOption('worklog')).toBe('worklog');
    expect(parseCommentKindOption('decision')).toBe('decision');
    expect(parseResolutionOption('no-action')).toBe('no-action');
    expect(['1', '100'].map(parseCaseLimitOption)).toEqual([1, 100]);
  });

  it('refuses any other', () => {
    expect(() => parseStatusFilter('closed')).toThrow('--status must be open, in-work, pending, escalated or resolved.');
    expect(() => parseChannelOption('all')).toThrow('--channel must be activity or worklog.');
    expect(() => parseCommentKindOption('Note')).toThrow('--kind must be note, decision or problem.');
    expect(() => parseResolutionOption('done')).toThrow('--resolution must be completed, duplicate, cancelled or no-action.');
  });

  it.each([['0'], ['101'], ['1.5'], ['-1'], ['ten'], [''], ['1e1']])('refuses the limit %j', (option) => {
    expect(() => parseCaseLimitOption(option)).toThrow('--limit must be an integer from 1 to 100.');
  });
});

describe('parseNewStatus', () => {
  it('reads a status with the reason that belongs to it', () => {
    expect(parseNewStatus({})).toBeNull();
    expect(parseNewStatus({ status: 'in-work' })).toEqual({ status: 'in-work' });
    expect(parseNewStatus({ status: 'pending', reason: 'Waiting for the courier' })).toEqual({ status: 'pending', reason: 'Waiting for the courier' });
    expect(parseNewStatus({ status: 'escalated', reason: 'Too large for me' })).toEqual({ status: 'escalated', reason: 'Too large for me' });
  });

  it.each([['open'], ['resolved'], ['closed']])('refuses %s, which another command gives or no case has', (status) => {
    expect(() => parseNewStatus({ status })).toThrow(
      '--status must be in-work, pending or escalated. Use walde case resolve or walde case reopen for the others.',
    );
  });

  it('refuses a status without its reason, and a reason without its status', () => {
    expect(() => parseNewStatus({ status: 'pending' })).toThrow('--status pending needs --reason <text>.');
    expect(() => parseNewStatus({ status: 'escalated' })).toThrow('--status escalated needs --reason <text>.');
    const misplaced = '--reason goes with --status pending or --status escalated.';
    expect(() => parseNewStatus({ reason: 'Waiting' })).toThrow(misplaced);
    expect(() => parseNewStatus({ status: 'in-work', reason: 'Waiting' })).toThrow(misplaced);
  });
});
