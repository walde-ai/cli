import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SiteTaskError } from '@walde.ai/sdk';

import { CloudErrorPresenterV1, formatErrorInstant } from '@/cli/infra/presenters/cloud-error-presenter-v1';

function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

const FAILED: SiteTaskError = {
  siteId: 'k3v9q2m7xw1p0zr8t4yb',
  errorId: 'Bx7c1hzGliAEJ0Q=',
  taskName: 'checkout-api',
  taskKind: 'api',
  outcome: 'failed',
  occurredAt: '2026-12-16T11:59:59.000Z',
  errorName: 'Error',
  errorMessage: 'connect ECONNREFUSED 10.0.3.7:5432',
  errorStack: 'Error: connect ECONNREFUSED 10.0.3.7:5432\n    at handler (/var/task/index.js:2:41157)',
  reason: '',
  durationMs: 214,
};

describe('CloudErrorPresenterV1', () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let originalExitCode: typeof process.exitCode;

  beforeEach(() => {
    originalExitCode = process.exitCode;
    process.exitCode = undefined;
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.exitCode = originalExitCode;
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it('prints a failed record as the spec shows it', () => {
    new CloudErrorPresenterV1().presentTaskError(FAILED, { json: false });

    expect(stripAnsi(String(logSpy.mock.calls[0]?.[0]))).toBe(
      [
        '✓ Error Bx7c1hzGliAEJ0Q= on site k3v9q2m7xw1p0zr8t4yb',
        '',
        '  When:     2026-12-16 11:59:59 UTC',
        '  Task:     checkout-api (api)',
        '  Outcome:  Task failed',
        '  Error:    Error: connect ECONNREFUSED 10.0.3.7:5432',
        '',
        '    Error: connect ECONNREFUSED 10.0.3.7:5432',
        '        at handler (/var/task/index.js:2:41157)',
        '',
        '  Duration: 214 ms',
      ].join('\n'),
    );
    expect(process.exitCode).toBeUndefined();
  });

  it('prints a misconfigured record with its reason, and no stack or duration', () => {
    new CloudErrorPresenterV1().presentTaskError(
      { ...FAILED, outcome: 'misconfigured', errorName: '', errorStack: '', durationMs: 0, reason: 'invalid-environment', errorMessage: 'API_BASE_URL is not set' },
      { json: false },
    );

    const output = stripAnsi(String(logSpy.mock.calls[0]?.[0]));
    expect(output).toContain('  Outcome:  Task misconfigured');
    expect(output).toContain('  Reason:   invalid-environment');
    expect(output).toContain('  Error:    API_BASE_URL is not set');
    expect(output).not.toContain('Duration');
  });

  it('prints the record alone as indented JSON with --json', () => {
    new CloudErrorPresenterV1().presentTaskError(FAILED, { json: true });

    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(logSpy.mock.calls[0]?.[0]))).toEqual(FAILED);
    expect(String(logSpy.mock.calls[0]?.[0])).toBe(JSON.stringify(FAILED, null, 2));
  });

  it('prints a miss as two lines on standard error and exits 1', () => {
    new CloudErrorPresenterV1().presentNotFound({ siteId: 'site-1', errorId: 'Kq2Vn7xLpQ0Ta1M=', lookbackDays: 30 });

    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy.mock.calls.map((call) => stripAnsi(String(call[0])))).toEqual([
      '✗ No task failure of site site-1 carries error id Kq2Vn7xLpQ0Ta1M= in the last 30 days.',
      "  A failure's log line takes a few seconds to become searchable. Retry shortly after the failure; if the id still is not found, send it to Walde support.",
    ]);
    expect(process.exitCode).toBe(1);
  });

  it("prints other refusals with the API's message and exits 1", () => {
    new CloudErrorPresenterV1().presentError("site/not-found: Site 'x' not found");

    expect(stripAnsi(String(errorSpy.mock.calls[0]?.[0]))).toBe("✗ Error: site/not-found: Site 'x' not found");
    expect(process.exitCode).toBe(1);
  });

  it('formats an ISO instant in UTC and passes anything else through', () => {
    expect(formatErrorInstant('2026-12-16T11:59:59.123Z')).toBe('2026-12-16 11:59:59 UTC');
    expect(formatErrorInstant('yesterday')).toBe('yesterday');
  });
});
