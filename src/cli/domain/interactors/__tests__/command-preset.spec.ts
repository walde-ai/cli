import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ProjectWorkspaceConfig } from '@walde.ai/sdk';
import { cognitoDomainPrefix, cognitoRedirectUri } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import { CommandPresetAdd } from '@/cli/domain/interactors/command-preset-add';
import { CommandPresetInfo } from '@/cli/domain/interactors/command-preset-info';
import type { PresetSiteResolver, PresetWorkspace } from '@/cli/domain/interactors/preset-redirect';

const SITE_ID = 'k3v9q2m7xw1p0zr8t4yb';
const REDIRECT = cognitoRedirectUri(cognitoDomainPrefix(SITE_ID, 'users'), 'eu-central-1');

describe('walde preset', () => {
  let workspaceDir: string;
  let logs: string[];
  let workspace: PresetWorkspace;

  const linked: PresetSiteResolver = async () => ({ siteId: SITE_ID, region: 'eu-central-1' });
  const unlinked: PresetSiteResolver = async () => null;

  beforeEach(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'walde-cli-preset-'));
    const config = { projectId: 'p-1', ui: { workingDirectory: 'dev/ui', distFolder: 'dist', buildCommand: null } };
    fs.writeFileSync(path.join(workspaceDir, 'walde.json'), JSON.stringify(config));
    workspace = { rootPath: workspaceDir, config: config as unknown as ProjectWorkspaceConfig };
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(' '));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(workspaceDir, { recursive: true, force: true });
  });

  it('add auth writes the one-line file and prints the setup with the redirect URI', async () => {
    await new CommandPresetAdd({ resolveSite: linked, findWorkspace: async () => workspace }).execute({ kind: 'auth' });

    expect(REDIRECT).toMatch(new RegExp(`^https://w-${SITE_ID}-[0-9a-f]{8}\\.auth\\.eu-central-1\\.amazoncognito\\.com/oauth2/idpresponse$`));
    expect(logs).toEqual([
      'Created dev/cloud/src/presets/auth.ts (preset "auth", user pool "users").',
      '',
      'Before you push, create an OAuth client in Google Cloud (type "Web application") and set:',
      '  walde env set variable GOOGLE_CLIENT_ID <client id>',
      '  walde env set secret GOOGLE_CLIENT_SECRET',
      'Authorized redirect URI to add to the Google OAuth client:',
      `  ${REDIRECT}`,
    ]);
    expect(fs.readFileSync(path.join(workspaceDir, 'dev/cloud/src/presets/auth.ts'), 'utf8')).toBe(
      "import { WaldeAuthPreset } from '@walde.ai/sdk/node';\n\nexport class Auth extends WaldeAuthPreset {}\n",
    );
  });

  it('add prints the info hint instead of the redirect URI when no site resolves, and honours --name', async () => {
    await new CommandPresetAdd({ resolveSite: unlinked, findWorkspace: async () => workspace }).execute({
      kind: 'auth',
      name: 'members',
    });
    expect(logs[0]).toBe('Created dev/cloud/src/presets/members.ts (preset "members", user pool "users").');
    expect(logs.slice(-1)).toEqual(['Run walde preset info members after linking a site to see the redirect URI.']);
    expect(logs).toHaveLength(6);
  });

  it('add refuses an unknown kind and an existing file', async () => {
    const add = new CommandPresetAdd({ resolveSite: linked, findWorkspace: async () => workspace });
    await expect(add.execute({ kind: 'billing' })).rejects.toThrow(
      new UserError('Unknown preset "billing". Available presets: auth.'),
    );
    await add.execute({ kind: 'auth' });
    await expect(add.execute({ kind: 'auth' })).rejects.toThrow('dev/cloud/src/presets/auth.ts already exists.');
  });

  it('add refuses outside a project with the workspace detection error', async () => {
    const add = new CommandPresetAdd({
      resolveSite: linked,
      findWorkspace: async () => {
        throw new UserError('No walde.json found in current directory or any parent directory. Run `walde init` first or pass --target-path.');
      },
    });
    await expect(add.execute({ kind: 'auth' })).rejects.toThrow(/No walde.json found/);
  });

  it('info prints the setup lines and the redirect URI of every Google pool', async () => {
    await new CommandPresetInfo({
      resolveSite: linked,
      findWorkspace: async () => workspace,
      readPresetPools: async () => [
        { name: 'users', google: { clientIdVariable: 'GOOGLE_CLIENT_ID', clientSecretSecret: 'GOOGLE_CLIENT_SECRET' } },
        { name: 'staff', google: null },
      ],
    }).execute({ name: 'auth' });
    expect(logs).toEqual([
      'Before you push, create an OAuth client in Google Cloud (type "Web application") and set:',
      '  walde env set variable GOOGLE_CLIENT_ID <client id>',
      '  walde env set secret GOOGLE_CLIENT_SECRET',
      'Authorized redirect URI to add to the Google OAuth client:',
      `  ${REDIRECT}`,
    ]);
  });

  it('info refuses a preset without a file', async () => {
    const info = new CommandPresetInfo({ resolveSite: linked, findWorkspace: async () => workspace });
    await expect(info.execute({ name: 'auth' })).rejects.toThrow(
      new UserError('No preset "auth" in dev/cloud/src/presets.'),
    );
  });
});
