import { Command } from 'commander';

import { CommandPresetAdd } from '@/cli/domain/interactors/command-preset-add';
import { PresetSiteResolver } from '@/cli/domain/interactors/preset-redirect';
import { Runtime } from '@/cli/infra/runtime';

export type PresetAddDependencies = {
  readonly resolveSite: PresetSiteResolver;
};

export function createPresetAddCommand(deps: PresetAddDependencies): Command {
  const command = new Command('add');

  command
    .description('Write a preset file from its template (kinds: auth)')
    .argument('<kind>', 'Preset kind (auth)')
    .option('--name <file>', 'Preset file name under dev/cloud/src/presets (defaults to the kind)')
    .option('--site-id <siteId>', 'Site whose redirect URI to print (overrides --target)')
    .option('--target <stage>', 'Project stage whose site to use (defaults to prod)')
    .action(async (kind: string, options: { name?: string; siteId?: string; target?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        await new CommandPresetAdd({ resolveSite: deps.resolveSite }).execute({
          kind,
          name: options.name,
          siteId: options.siteId,
          target: options.target,
        });
      });
    });

  return command;
}
