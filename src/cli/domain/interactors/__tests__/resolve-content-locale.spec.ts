import { describe, it, expect, vi } from 'vitest';
import { none, some, Site, SiteState } from '@walde.ai/sdk';

import { ResolveContentLocale, describeContentLocaleSource, type ISiteLocaleReader } from '../resolve-content-locale';
import { UserError } from '@/cli/domain/exceptions';

interface FakeResult {
  isErr(): boolean;
  isOk(): boolean;
  value?: Site;
  error?: string;
}

function makeReader(result: { isErr: boolean; value?: Site; error?: string }): ISiteLocaleReader & { get: ReturnType<typeof vi.fn>; site: ReturnType<typeof vi.fn> } {
  const settled: FakeResult = result.isErr
    ? { isErr: () => true, isOk: () => false, error: result.error }
    : { isErr: () => false, isOk: () => true, value: result.value };
  const get = vi.fn(() => ({ resolve: async (): Promise<FakeResult> => settled }));
  const site = vi.fn(() => ({ get }));
  return { get, site };
}

function makeSite(code: string | null): Site {
  return new Site('site-1', 'Bonanno', SiteState.UPDATED, 'eu-central-1', none(), [], null, code === null ? none() : some(code as never));
}

describe('ResolveContentLocale', () => {
  it('takes the flag first, without reading the site', async () => {
    const reader = makeReader({ isErr: false, value: makeSite('de-de') });

    const result = await new ResolveContentLocale(reader).execute({ flagLocale: 'en-gb', siteId: 'site-1' });

    expect(result).toEqual({ locale: 'en-gb', source: 'flag', warning: null });
    expect(reader.get).not.toHaveBeenCalled();
  });

  it('refuses a flag outside the catalogue before any network call', async () => {
    const reader = makeReader({ isErr: false, value: makeSite('it-it') });

    await expect(new ResolveContentLocale(reader).execute({ flagLocale: 'xx-xx', siteId: 'site-1' })).rejects.toThrow(UserError);
    await expect(new ResolveContentLocale(reader).execute({ flagLocale: 'xx-xx', siteId: 'site-1' })).rejects.toThrow('--locale');
    await expect(new ResolveContentLocale(reader).execute({ flagLocale: 'IT-IT', siteId: 'site-1' })).rejects.toThrow('--locale');
    expect(reader.get).not.toHaveBeenCalled();
  });

  it("falls back to the site's primary language when the flag is absent", async () => {
    const reader = makeReader({ isErr: false, value: makeSite('it-it') });

    const result = await new ResolveContentLocale(reader).execute({ siteId: 'site-1' });

    expect(reader.site).toHaveBeenCalledWith({ id: 'site-1' });
    expect(result).toEqual({ locale: 'it-it', source: 'site', warning: null });
  });

  it('resolves the default for a site that declared no language', async () => {
    const reader = makeReader({ isErr: false, value: makeSite(null) });

    const result = await new ResolveContentLocale(reader).execute({ siteId: 'site-1' });

    expect(result).toEqual({ locale: 'en-us', source: 'default', warning: null });
  });

  it('resolves the default with a warning, instead of aborting, when the site read fails', async () => {
    const reader = makeReader({ isErr: true, error: 'Forbidden' });

    const result = await new ResolveContentLocale(reader).execute({ siteId: 'site-1' });

    expect(result.locale).toBe('en-us');
    expect(result.source).toBe('default');
    expect(result.warning).toContain('Could not read the primary language of site site-1');
    expect(result.warning).toContain('publishing in en-us');
  });

  it('resolves the default with a warning when the result carries no site', async () => {
    const reader = makeReader({ isErr: false, value: undefined });

    const result = await new ResolveContentLocale(reader).execute({ siteId: 'site-1' });

    expect(result.source).toBe('default');
    expect(result.warning).not.toBeNull();
  });
});

describe('describeContentLocaleSource', () => {
  it('names each source the way the Publishing locale line prints it', () => {
    expect(describeContentLocaleSource('flag')).toBe('(--locale)');
    expect(describeContentLocaleSource('site')).toBe("(the site's primary language)");
    expect(describeContentLocaleSource('default')).toBe('(default: the site has no primary language)');
  });
});
