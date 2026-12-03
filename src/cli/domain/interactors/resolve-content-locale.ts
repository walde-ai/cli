import { type Locale, isLocale, type Site } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';

/**
 * Where the publishing locale came from, in the resolution order:
 * the `--locale` flag, the target site's declared primary language,
 * or the SDK default when the site declared none.
 */
export type ContentLocaleSource = 'flag' | 'site' | 'default';

/**
 * The site-reading surface the resolution needs — a structural view of
 * the SDK admin's `site({ id }).get()` future, so the interactor is
 * testable without building an admin.
 */
export interface ISiteLocaleReader {
  site(params: { id: string }): {
    get(): { resolve(): Promise<{ isOk(): boolean; isErr(): boolean; value?: Site; error?: string }> };
  };
}

export interface ResolveContentLocaleOptions {
  /** The `--locale` flag value, when given. */
  flagLocale?: string;
  /** The target site the command already resolved. */
  siteId: string;
}

export interface ResolvedContentLocale {
  locale: Locale;
  source: ContentLocaleSource;
  /** A non-fatal note to print when the site's language could not be read. */
  warning: string | null;
}

/** The locale every command published in before sites could declare a language. */
export const DEFAULT_CONTENT_LOCALE: Locale = 'en-us';

/**
 * Resolves the locale a content command publishes in: the `--locale`
 * flag; otherwise the target site's primary language; otherwise `en-us`.
 * A flag value outside the catalogue is refused before any network call;
 * a failed site read degrades to the default with a warning instead of
 * aborting the push (the CLI's posture for non-fatal failures).
 */
export class ResolveContentLocale {
  constructor(private readonly siteReader: ISiteLocaleReader) {}

  async execute({ flagLocale, siteId }: ResolveContentLocaleOptions): Promise<ResolvedContentLocale> {
    if (flagLocale !== undefined) {
      if (!isLocale(flagLocale)) {
        throw new UserError(`--locale must be one of the supported locale codes (for example it-it), but '${flagLocale}' is not.`);
      }
      return { locale: flagLocale, source: 'flag', warning: null };
    }

    const result = await this.siteReader.site({ id: siteId }).get().resolve();
    if (result.isErr() || result.value === undefined) {
      return {
        locale: DEFAULT_CONTENT_LOCALE,
        source: 'default',
        warning: `Could not read the primary language of site ${siteId}; publishing in ${DEFAULT_CONTENT_LOCALE}.`,
      };
    }

    const declared = result.value.defaultLocale;
    if (declared.isSome()) {
      return { locale: declared.value, source: 'site', warning: null };
    }
    return { locale: DEFAULT_CONTENT_LOCALE, source: 'default', warning: null };
  }
}

/** The parenthetical of the `Publishing locale:` line, per source. */
export function describeContentLocaleSource(source: ContentLocaleSource): string {
  if (source === 'flag') {
    return '(--locale)';
  }
  if (source === 'site') {
    return "(the site's primary language)";
  }
  return '(default: the site has no primary language)';
}
