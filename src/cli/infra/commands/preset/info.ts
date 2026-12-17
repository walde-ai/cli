import { Command } from 'commander';

import { CommandPresetInfo } from '@/cli/domain/interactors/command-preset-info';
import { PresetSiteResolver } from '@/cli/domain/interactors/preset-redirect';
import { Runtime } from '@/cli/infra/runtime';

export type PresetInfoDependencies = {
  readonly resolveSite: PresetSiteResolver;
};

export function createPresetInfoCommand(deps: PresetInfoDependencies): Command {
  const command = new Command('info');

  command
    .description('Print the environment entries and the Google redirect URI of a preset')
    .argument('<name>', 'Preset name: its file name under dev/cloud/src/presets')
    .option('--site-id <siteId>', 'Site whose redirect URI to print (overrides --target)')
    .option('--target <stage>', 'Project stage whose site to use (defaults to prod)')
    .action(async (name: string, options: { siteId?: string; target?: string }) => {
      const runtime = new Runtime();
      await runtime.run(async () => {
        await new CommandPresetInfo({ resolveSite: deps.resolveSite }).execute({
          name,
          siteId: options.siteId,
          target: options.target,
        });
      });
    });

  return command;
}
