import { describe, it, expect, vi, afterEach } from 'vitest';
import { none, some, Site, SiteState } from '@walde.ai/sdk';

import { SitePresenterV1 } from '@/cli/infra/presenters/site-presenter-v1';
import { DefaultPresenterConfig } from '@/cli/infra/presenters/default-presenter-config';

/**
 * The site summary of `walde site create` carries the primary language on
 * its own line — the declared code, or "Not set" for an undeclared site.
 */

function makePresenter(): SitePresenterV1 {
  return new SitePresenterV1(
    { start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() },
    { text: vi.fn(), select: vi.fn(), confirm: vi.fn(), password: vi.fn() },
    DefaultPresenterConfig
  );
}

function makeSite(code: string | null): Site {
  return new Site('f3l28mzjgir93hs641qp0', 'bonanno-prod', SiteState.UPDATE_REQUESTED, 'eu-central-1', none(), [], null, code === null ? none() : some(code as never));
}

describe('SitePresenterV1 requestDeleteConfirmation', () => {
  it('names the cases, which nothing brings back', async () => {
    const confirm = vi.fn(async () => true);
    const presenter = new SitePresenterV1({ start: vi.fn(), stop: vi.fn(), succeed: vi.fn(), fail: vi.fn() }, { text: vi.fn(), select: vi.fn(), confirm, password: vi.fn() }, DefaultPresenterConfig);
    await expect(presenter.requestDeleteConfirmation('site-1')).resolves.toBe(true);
    const question = 'Are you sure you want to delete site site-1 with all its cases, their runs, comments and files? This cannot be undone.';
    expect(confirm).toHaveBeenCalledWith(question, false, { skipFlag: '--confirm' });
  });
});

describe('SitePresenterV1 presentSiteCreated primary language line', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prints the declared primary language between Region and URL', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    makePresenter().presentSiteCreated(makeSite('it-it'));

    const lines = log.mock.calls.map(([line]) => String(line ?? ''));
    const regionIndex = lines.findIndex((line) => line.includes('Region:'));
    const languageIndex = lines.findIndex((line) => line.includes('Primary language:'));
    const urlIndex = lines.findIndex((line) => line.includes('URL:'));
    expect(languageIndex).toBeGreaterThan(-1);
    expect(languageIndex).toBe(regionIndex + 1);
    expect(urlIndex).toBe(languageIndex + 1);
    expect(lines[languageIndex]).toContain('Primary language:  it-it');
  });

  it('prints Not set for an undeclared site', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    makePresenter().presentSiteCreated(makeSite(null));

    expect(log.mock.calls.map(([line]) => String(line ?? '')).find((line) => line.includes('Primary language:'))).toContain('Primary language:  Not set');
  });
});
