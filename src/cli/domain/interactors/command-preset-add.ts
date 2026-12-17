import { MakeWaldeWorkspace, unknownPresetKindMessage, PRESET_KINDS_AVAILABLE } from '@walde.ai/sdk';

import { UserError } from '@/cli/domain/exceptions';
import {
  PresetSiteOptions,
  PresetSiteResolver,
  PresetWorkspace,
  findPresetWorkspace,
  presetGoogleLines,
} from '@/cli/domain/interactors/preset-redirect';

export interface CommandPresetAddOptions extends PresetSiteOptions {
  /** The preset kind: `auth`. */
  readonly kind: string;
  /** The preset's file name; the kind when omitted. */
  readonly name?: string;
}

export interface CommandPresetAddDependencies {
  readonly resolveSite: PresetSiteResolver;
  /** The workspace detection; the nearest `walde.json` by default. */
  readonly findWorkspace?: () => Promise<PresetWorkspace>;
}

/**
 * Command interactor for `walde preset add <kind> [--name <file>]`: writes
 * the preset file through `MakeWaldeWorkspace().preset({ kind, name, path })`,
 * then prints what Google sign-in needs before a push, with the redirect URI
 * of each Google pool when the workspace resolves a site.
 */
export class CommandPresetAdd {
  constructor(private readonly deps: CommandPresetAddDependencies) {}

  async execute(options: CommandPresetAddOptions): Promise<void> {
    // An unknown kind is refused before the workspace is looked for.
    if (!PRESET_KINDS_AVAILABLE.includes(options.kind)) {
      throw new UserError(unknownPresetKindMessage(options.kind));
    }
    const workspace = await (this.deps.findWorkspace ?? findPresetWorkspace)();

    const result = await MakeWaldeWorkspace()
      .preset({ kind: options.kind, ...(options.name === undefined ? {} : { name: options.name }), path: workspace.rootPath })
      .scaffold()
      .resolve();
    if (result.isErr()) {
      throw new UserError(result.unwrapErr());
    }
    const scaffolded = result.unwrap();

    const pools = scaffolded.userPools.map((pool) => `user pool "${pool}"`).join(', ');
    console.log(`Created ${scaffolded.fileName} (preset "${scaffolded.presetName}"${pools.length > 0 ? `, ${pools}` : ''}).`);
    if (scaffolded.googlePools.length === 0) {
      return;
    }
    const site = await this.deps.resolveSite(workspace.config, options);
    console.log('');
    for (const line of presetGoogleLines(scaffolded.presetName, scaffolded.googlePools, site)) {
      console.log(line);
    }
  }
}
