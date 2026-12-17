import { Command } from 'commander';
import { CredentialsProvider } from '@walde.ai/sdk';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import { IPackageInstaller } from '@/cli/domain/ports/out/package-installer';
import { CommandWorkspaceInitFactory } from '@/cli/infra/factories/command-workspace-init-factory';
import { Runtime } from '@/cli/infra/runtime';

export type InitDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  packageInstaller: IPackageInstaller;
};

/**
 * Creates the init command.
 *
 * `walde init [project-id]` bootstraps a local workspace. When a project-id is
 * supplied it writes walde.json with the default UI settings after one
 * confirmation and scaffolds the workspace. Without a project-id the command
 * expects an existing walde.json that already contains a projectId, waits for
 * the project to become ACTIVE, and prompts for the UI settings. Both forms then
 * install the npm dependencies of dev/cloud and dev/ui unless --skip-install.
 * --confirm skips the prompts; without a terminal the command requires it.
 */
export function createInitCommand(deps: InitDependencies): Command {
  const command = new Command('init');

  command
    .description('Initialise a Walde workspace')
    .argument('[project-id]', 'Project ID to initialise (creates walde.json when provided)')
    .option('--path <path>', 'Workspace directory path (defaults to current directory)')
    .option('--skip-install', 'Do not run npm install in dev/cloud and dev/ui after scaffolding')
    .option('--confirm', 'Skip the confirmation prompt (and, without a project ID, take the default UI settings)')
    .action(async (projectId, options) => {
      await executeInit(deps, projectId, options);
    });

  return command;
}

async function executeInit(deps: InitDependencies, projectId: string | undefined, options: { path?: string; skipInstall?: boolean; confirm?: boolean }): Promise<void> {
  const runtime = new Runtime();
  await runtime.run(async () => {
    const commandWorkspaceInit = CommandWorkspaceInitFactory.Create(
      deps.credentialsProvider,
      deps.configLoader,
      deps.packageInstaller
    );

    await commandWorkspaceInit.execute({
      targetPath: options.path,
      projectId,
      skipInstall: options.skipInstall === true,
      confirm: options.confirm === true,
    });
  });
}
