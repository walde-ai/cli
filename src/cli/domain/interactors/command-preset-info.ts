import { MakeWaldeWorkspace, PresetUserPoolInfo } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import {
  PresetSiteOptions,
  PresetSiteResolver,
  PresetWorkspace,
  findPresetWorkspace,
  presetGoogleLines,
} from '@/cli/domain/interactors/preset-redirect';

export interface CommandPresetInfoOptions extends PresetSiteOptions {
  /** The preset's name: its file name under `dev/cloud/src/presets`. */
  readonly name: string;
}

export interface CommandPresetInfoDependencies {
  readonly resolveSite: PresetSiteResolver;
  /** The workspace detection; the nearest `walde.json` by default. */
  readonly findWorkspace?: () => Promise<PresetWorkspace>;
  /** Reads the pools a preset contributes; the SDK's workspace reader by default. */
  readonly readPresetPools?: (rootPath: string, name: string) => Promise<readonly PresetUserPoolInfo[]>;
}

async function readWithWorkspace(rootPath: string, name: string): Promise<readonly PresetUserPoolInfo[]> {
  const result = await MakeWaldeWorkspace().preset({ name, path: rootPath }).userPools().resolve();
  if (result.isErr()) {
    const error = result.unwrapErr();
    throw new UserError(typeof error === 'string' ? error : error.message);
  }
  return result.unwrap();
}

/**
 * Command interactor for `walde preset info <name>`: reads the preset file
 * with the push's reader and prints, for the Google pools it contributes,
 * the environment entries and the redirect URI of each, as
 * `walde preset add` prints them.
 */
export class CommandPresetInfo {
  constructor(private readonly deps: CommandPresetInfoDependencies) {}

  async execute(options: CommandPresetInfoOptions): Promise<void> {
    const workspace = await (this.deps.findWorkspace ?? findPresetWorkspace)();
    const pools = await (this.deps.readPresetPools ?? readWithWorkspace)(workspace.rootPath, options.name);

    const googlePools = pools.flatMap((pool) =>
      pool.google === null ? [] : [{ pool: pool.name, ...pool.google }],
    );
    if (googlePools.length === 0) {
      console.log(`The preset "${options.name}" contributes no user pool with Google sign-in.`);
      return;
    }
    const site = await this.deps.resolveSite(workspace.config, options);
    for (const line of presetGoogleLines(options.name, googlePools, site)) {
      console.log(line);
    }
  }
}
