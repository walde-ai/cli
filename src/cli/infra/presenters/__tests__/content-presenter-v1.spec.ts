import { describe, it, expect, vi, afterEach } from 'vitest';

import { ContentPresenterV1 } from '@/cli/infra/presenters/content-presenter-v1';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';

/**
 * The user-facing lines of `walde content delete` and `walde content
 * restore`: the delete confirms on one line (the id and the restore
 * command), the restore shows the restored identity.
 */

function makePresenter(): ContentPresenterV1 {
  return new ContentPresenterV1(
    { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() },
    { start: vi.fn(), update: vi.fn(), stop: vi.fn() },
    DefaultPresenterConfig
  );
}

describe('ContentPresenterV1 soft-delete and restore lines', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prints the delete confirmation on one line, naming the id and the restore command', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    makePresenter().showDeleted('content-1');

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('✓ Content content-1 deleted — restore it with: walde content restore content-1');
  });

  it('prints the restored identity: key and id, then name and state', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    makePresenter().showRestored({ id: 'content-1', name: 'Home page', key: 'home/main', state: 'PUBLISHED' });

    expect(log.mock.calls.map(([line]) => line)).toEqual([
      "✓ Restored content 'home/main' (id: content-1)",
      '  Name: Home page',
      '  State: PUBLISHED',
    ]);
  });

  it('prints the Publishing locale line with the parenthetical of its source', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const presenter = makePresenter();

    presenter.showPublishingLocale('it-it', 'site');
    presenter.showPublishingLocale('en-gb', 'flag');
    presenter.showPublishingLocale('en-us', 'default');

    expect(log.mock.calls.map(([line]) => line)).toEqual([
      "Publishing locale: it-it (the site's primary language)",
      'Publishing locale: en-gb (--locale)',
      'Publishing locale: en-us (default: the site has no primary language)',
    ]);
  });
});

describe('ContentPresenterV1 error exit code', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined as unknown as typeof process.exitCode;
  });

  it('prints the error and marks the command failed, as the format presenter does', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    makePresenter().showError("Reference 'brand' points at content 'vb-electric', which does not exist");

    expect(process.exitCode).toBe(1);
  });
});
