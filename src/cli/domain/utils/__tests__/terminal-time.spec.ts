import { describe, expect, it } from 'vitest';

import { formatClockTime, formatDay, formatDuration, formatFullTime, formatFullTimeInWords, formatTableTime } from '@/cli/domain/utils/terminal-time';

describe('times', () => {
  it('formats the times of a table and of a detail', () => {
    expect(formatTableTime('2026-12-16T10:32:41Z', 'UTC')).toBe('16 Dec 10:32');
    expect(formatTableTime('2026-12-16T10:32:41Z', 'Europe/Rome')).toBe('16 Dec 11:32');
    expect(formatFullTime('2026-12-17T11:21:06Z', 'UTC')).toBe('17 Dec 2026, 11:21');
    expect(formatFullTime('2027-09-01T11:21:06Z', 'UTC')).toBe('1 Sep 2027, 11:21');
    expect(formatFullTimeInWords('2027-01-07T09:30:00Z', 'Europe/Rome')).toBe('7 January 2027, 10:30');
  });

  it('formats a day and a time of the day, which can differ from the ones in UTC', () => {
    expect(formatDay('2026-12-27T23:30:05Z', 'UTC')).toBe('27 Dec 2026');
    expect(formatDay('2026-12-27T23:30:05Z', 'Europe/Rome')).toBe('28 Dec 2026');
    expect(formatClockTime('2026-12-27T23:30:05Z', 'Europe/Rome')).toBe('00:30:05');
  });

  it('formats durations', () => {
    expect(formatDuration('2026-12-17T11:20:02Z', '2026-12-17T11:20:50Z')).toBe('48 s');
    expect(formatDuration('2026-12-17T11:20:02Z', '2026-12-17T11:22:07Z')).toBe('2 min 5 s');
  });

  it('prints a time that it cannot read as it is, and no duration from it', () => {
    expect(formatTableTime('soon', 'UTC')).toBe('soon');
    expect(formatFullTime('soon', 'UTC')).toBe('soon');
    expect(formatFullTimeInWords('soon', 'UTC')).toBe('soon');
    expect(formatDay('soon', 'UTC')).toBe('soon');
    expect(formatClockTime('soon', 'UTC')).toBe('soon');
    expect(formatDuration('soon', '2026-12-17T11:22:07Z')).toBeUndefined();
  });
});
