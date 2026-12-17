import {
  CredentialsProvider,
  FileWorkspaceConfigRepo,
  MakeWaldeAdmin,
  ProjectWorkspaceConfig,
  cognitoDomainPrefix,
  cognitoRedirectUri,
} from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IProjectRepository } from '@/cli/domain/ports/out/project-repository';

/** The site a preset's redirect URIs are computed for: its id and the region its pools live in. */
export interface PresetRedirectSite {
  readonly siteId: string;
  readonly region: string;
}

/** Options that select the site, as `walde push` takes them. */
export interface PresetSiteOptions {
  readonly siteId?: string;
  readonly target?: string;
}

/**
 * Resolves the site of the workspace as `walde push` resolves it, or answers
 * null when none resolves: no project stage, no credentials, a site that
 * cannot be read, or a site without a region.
 */
export type PresetSiteResolver = (
  workspaceConfig: ProjectWorkspaceConfig,
  options: PresetSiteOptions,
) => Promise<PresetRedirectSite | null>;

/** A pool that signs users in with Google, with the site variable and secret its provider reads. */
export interface PresetGooglePoolLines {
  readonly pool: string;
  readonly clientIdVariable: string;
  readonly clientSecretSecret: string;
}

/** The workspace a preset command runs in: its root and its `walde.json`. */
export interface PresetWorkspace {
  readonly rootPath: string;
  readonly config: ProjectWorkspaceConfig;
}

/** The workspace detection every project command uses, with its error. */
export async function findPresetWorkspace(): Promise<PresetWorkspace> {
  const found = await new FileWorkspaceConfigRepo().findWorkspaceWithRoot();
  if (!found) {
    throw new UserError(
      'No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.',
    );
  }
  return found;
}

/** The site resolver of the production CLI: `ResolveTarget`, then the site's region. */
export function createPresetSiteResolver(deps: {
  readonly credentialsProvider: CredentialsProvider;
  readonly configLoader: ILoadConfig;
  readonly projectRepository: IProjectRepository;
}): PresetSiteResolver {
  return async (workspaceConfig, options) => {
    try {
      const { siteId } = await new ResolveTarget(deps.projectRepository).execute({
        siteIdOption: options.siteId,
        targetOption: options.target,
        workspaceConfig,
      });
      const config = await deps.configLoader.execute();
      const walde = MakeWaldeAdmin({
        credentialsProvider: deps.credentialsProvider,
        endpoint: config.settings.endpoint,
        clientId: config.settings.clientId,
        region: config.settings.region,
        s3ClientFactory: config.s3ClientFactory,
      });
      const site = await walde.site({ id: siteId }).get().resolve();
      if (site.isErr()) {
        return null;
      }
      const region = site.unwrap().region;
      return region ? { siteId, region } : null;
    } catch {
      return null;
    }
  };
}

/**
 * The lines that tell the user what Google sign-in needs before a push: the
 * environment entries, then the redirect URI of each Google pool, or the
 * hint to run `walde preset info` once a site is linked.
 */
export function presetGoogleLines(
  presetName: string,
  googlePools: readonly PresetGooglePoolLines[],
  site: PresetRedirectSite | null,
): string[] {
  const lines: string[] = ['Before you push, create an OAuth client in Google Cloud (type "Web application") and set:'];
  const seen = new Set<string>();
  for (const pool of googlePools) {
    if (!seen.has(pool.clientIdVariable)) {
      seen.add(pool.clientIdVariable);
      lines.push(`  walde env set variable ${pool.clientIdVariable} <client id>`);
    }
    if (!seen.has(pool.clientSecretSecret)) {
      seen.add(pool.clientSecretSecret);
      lines.push(`  walde env set secret ${pool.clientSecretSecret}`);
    }
  }
  if (site === null) {
    lines.push(`Run walde preset info ${presetName} after linking a site to see the redirect URI.`);
    return lines;
  }
  lines.push('Authorized redirect URI to add to the Google OAuth client:');
  // Unproven live behaviour 9 (spec, Mocks and live behaviour): the prefix
  // domain `w-<siteId>-<hash8>` the redirect URI is built on fits Cognito's
  // domain rules for every site id format.
  for (const pool of googlePools) {
    lines.push(`  ${cognitoRedirectUri(cognitoDomainPrefix(site.siteId, pool.pool), site.region)}`);
  }
  return lines;
}
