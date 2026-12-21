import { Command } from 'commander';

import { CredentialsProvider, FileWorkspaceConfigRepo } from '@walde.ai/sdk';

import { CommandFilesCreate } from '@/cli/domain/interactors/command-files-create';
import { CommandFilesDelete } from '@/cli/domain/interactors/command-files-delete';
import { CommandFilesGet } from '@/cli/domain/interactors/command-files-get';
import { CommandFilesList } from '@/cli/domain/interactors/command-files-list';
import { CommandFilesLs } from '@/cli/domain/interactors/command-files-ls';
import { CommandFilesPut } from '@/cli/domain/interactors/command-files-put';
import type { FilesCommandDependencies } from '@/cli/domain/interactors/files-command-context';
import { IProjectRepository, ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IFilesPresenter } from '@/cli/domain/ports/presenters/i-files-presenter';
import { Runtime } from '@/cli/infra/runtime';
import { withCommonOptions } from '../common-options';

export type FilesCommandGroupDependencies = {
  credentialsProvider: CredentialsProvider;
  configLoader: ILoadConfig;
  presenter: IFilesPresenter;
  projectRepository: IProjectRepository;
};

interface SiteOptions {
  siteId?: string;
  target?: string;
}

function commandDependencies(deps: FilesCommandGroupDependencies): FilesCommandDependencies {
  return {
    credentialsProvider: deps.credentialsProvider,
    presenter: deps.presenter,
    workspaceConfigRepo: new FileWorkspaceConfigRepo(),
    resolveTarget: new ResolveTarget(deps.projectRepository),
    configLoader: deps.configLoader,
  };
}

function withSiteOptions(command: Command): Command {
  return command
    .option('--site-id <siteId>', 'Site identifier')
    .option('--target <stageName>', 'Project stage to resolve (default: prod)');
}

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

function run(action: () => Promise<void>): Promise<void> {
  return new Runtime().run(action);
}

export function createFilesCommandGroup(deps: FilesCommandGroupDependencies): Command {
  const command = new Command('files');
  command.description('Manage file stores');

  command.addCommand(withCommonOptions(new Command('create')
    .description('Scaffold a new file store under dev/cloud/src/files')
    .requiredOption('--name <Name>', "File store's PascalCase name, with or without the Files suffix (e.g. Avatars or AvatarsFiles)")
    .option('--public', 'Serve the files to everyone at /_walde/files/<store>/<path>; requires --accept')
    .option('--accept <contentType>', 'A content type the store accepts; repeat for more', collect, [])
    .option('--target-path <path>', 'Project root path (defaults to the nearest workspace root)')
    .action(async (options: { name: string; public?: boolean; accept: string[]; targetPath?: string }) => {
      await run(() => new CommandFilesCreate(deps.presenter).execute(options));
    })));

  command.addCommand(withCommonOptions(withSiteOptions(new Command('list')
    .description('List the file stores of a site'))
    .action(async (options: SiteOptions) => {
      await run(() => new CommandFilesList(commandDependencies(deps)).execute(options));
    })));

  command.addCommand(withCommonOptions(withSiteOptions(new Command('ls')
    .description('List the files of a file store')
    .argument('<store>', 'File store name')
    .option('--prefix <prefix>', 'List the files under this prefix', '')
    .option('--cursor <cursor>', 'Continue from the cursor a page printed')
    .option('--json', 'Print { "items": [...], "nextCursor": "" }'))
    .action(async (storeName: string, options: SiteOptions & { prefix: string; cursor?: string; json?: boolean }) => {
      await run(() => new CommandFilesLs(commandDependencies(deps)).execute({ storeName, ...options }));
    })));

  command.addCommand(withCommonOptions(withSiteOptions(new Command('put')
    .description('Write a file from disk into a file store')
    .argument('<store>', 'File store name')
    .requiredOption('--path <path>', 'Path of the file in the store')
    .requiredOption('--file <file>', 'File on disk to upload')
    .option('--content-type <contentType>', 'Content type; derived from the extension when omitted'))
    .action(async (storeName: string, options: SiteOptions & { path: string; file: string; contentType?: string }) => {
      await run(() => new CommandFilesPut(commandDependencies(deps)).execute({ storeName, ...options }));
    })));

  command.addCommand(withCommonOptions(withSiteOptions(new Command('get')
    .description("Print a file's metadata, or download it with --out")
    .argument('<store>', 'File store name')
    .requiredOption('--path <path>', 'Path of the file in the store')
    .option('--out <file>', 'Download the file to this path'))
    .action(async (storeName: string, options: SiteOptions & { path: string; out?: string }) => {
      await run(() => new CommandFilesGet(commandDependencies(deps)).execute({ storeName, ...options }));
    })));

  command.addCommand(withCommonOptions(withSiteOptions(new Command('delete')
    .description('Permanently delete a file from a file store')
    .argument('<store>', 'File store name')
    .requiredOption('--path <path>', 'Path of the file in the store')
    .option('--confirm', 'Skip the deletion confirmation prompt'))
    .action(async (storeName: string, options: SiteOptions & { path: string; confirm?: boolean }) => {
      await run(() => new CommandFilesDelete(commandDependencies(deps)).execute({ storeName, ...options, confirm: options.confirm === true }));
    })));

  return command;
}
