import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import { ContentPresenterV1 } from '@/cli/infra/presenters/content-presenter-v1';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';
import { PushPresenterV1 } from '@/cli/infra/presenters/push-presenter-v1';

/**
 * A push that reports a failure exits non-zero: the content push summary
 * with failed files, and the push presenter's error path.
 */

function makeContentPresenter(): ContentPresenterV1 {
  return new ContentPresenterV1(
    { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() },
    { start: vi.fn(), update: vi.fn(), stop: vi.fn() },
    DefaultPresenterConfig
  );
}

describe('push exit codes', () => {
  let previousExitCode: typeof process.exitCode;

  beforeEach(() => {
    previousExitCode = process.exitCode;
    process.exitCode = undefined;
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.exitCode = previousExitCode;
    vi.restoreAllMocks();
  });

  it('walde content push summary sets exit code 1 when any file failed', () => {
    makeContentPresenter().showPushSummary(2, 1);
    expect(process.exitCode).toBe(1);
  });

  it('walde content push summary leaves the exit code alone when every file pushed', () => {
    makeContentPresenter().showPushSummary(3, 0);
    expect(process.exitCode).toBeUndefined();
  });

  it('the push presenter error path sets exit code 1', () => {
    new PushPresenterV1().presentError(new Error('boom'));
    expect(process.exitCode).toBe(1);
  });
});
