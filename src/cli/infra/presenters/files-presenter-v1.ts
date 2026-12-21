import Table from 'cli-table3';

import type { SiteFileStore, WaldeFile } from '@walde.ai/sdk';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import type { IFilesPresenter, PresentFilesPageInput } from '@/cli/domain/ports/presenters/i-files-presenter';
import { CliTheme } from './cli-theme';

const MEBIBYTE = 1048576;

const BORDERLESS_TABLE_CHARS = {
  top: '',
  'top-mid': '',
  'top-left': '',
  'top-right': '',
  bottom: '',
  'bottom-mid': '',
  'bottom-left': '',
  'bottom-right': '',
  left: '',
  'left-mid': '',
  mid: '',
  'mid-mid': '',
  right: '',
  'right-mid': '',
  middle: ' ',
};

const TABLE_STYLE = { head: [], border: [], 'padding-left': 0, 'padding-right': 2 };

/** The MAX SIZE cell of `walde files list`: a multiple of 1,048,576 as `<n> MiB`, any other value as its byte count. */
export function formatFilesMaxSize(bytes: number): string {
  return bytes % MEBIBYTE === 0 ? `${bytes / MEBIBYTE} MiB` : String(bytes);
}

/** The MODIFIED cell of `walde files ls`: the UTC minute, `2026-12-18 10:12`. */
export function formatFileModified(modifiedAt: string): string {
  const date = new Date(modifiedAt);
  if (Number.isNaN(date.getTime())) {
    return modifiedAt;
  }
  return date.toISOString().slice(0, 16).replace('T', ' ');
}

export class FilesPresenterV1 implements IFilesPresenter {
  constructor(private readonly prompt: IPromptComponent) {}

  public presentFilesCreated(input: { name: string; fileName: string; className: string }): void {
    console.log(`✓ Created file store '${input.name}'`);
    console.log(`  Store: ${input.fileName}`);
    console.log(`  Class: ${input.className}`);
  }

  public presentFileStores(stores: readonly SiteFileStore[]): void {
    if (stores.length === 0) {
      console.log(CliTheme.soft('No file stores found.'));
      return;
    }
    const table = new Table({
      head: ['NAME', 'ACCESS', 'MAX SIZE', 'PROTECTED'].map((heading): string => CliTheme.accent(heading)),
      style: TABLE_STYLE,
      chars: BORDERLESS_TABLE_CHARS,
    });
    for (const store of stores) {
      table.push([
        CliTheme.body(store.name),
        CliTheme.body(store.access),
        CliTheme.body(formatFilesMaxSize(store.maxSizeBytes)),
        CliTheme.body(store.terminationProtection ? 'yes' : 'no'),
      ]);
    }
    console.log(table.toString());
  }

  public presentFilesPage(input: PresentFilesPageInput): void {
    if (input.json) {
      console.log(JSON.stringify({ items: input.page.items, nextCursor: input.page.nextCursor }, null, 2));
      return;
    }
    if (input.page.items.length === 0 && input.page.nextCursor === '') {
      console.log(CliTheme.soft(`No files under "${input.prefix}" in file store '${input.storeName}'.`));
      return;
    }
    const table = new Table({
      head: ['PATH', 'SIZE', 'MODIFIED'].map((heading): string => CliTheme.accent(heading)),
      style: TABLE_STYLE,
      chars: BORDERLESS_TABLE_CHARS,
    });
    for (const item of input.page.items) {
      table.push([CliTheme.body(item.path), CliTheme.body(String(item.size)), CliTheme.body(formatFileModified(item.modifiedAt))]);
    }
    console.log(table.toString());
    if (input.page.nextCursor !== '') {
      const command = ['walde', 'files', 'ls', input.storeName];
      if (input.prefix !== '') {
        command.push('--prefix', input.prefix);
      }
      command.push('--cursor', input.page.nextCursor);
      console.log('');
      console.log(CliTheme.soft(`More files: ${command.join(' ')}`));
    }
  }

  public presentFileSaved(input: { storeName: string; path: string }): void {
    console.log(CliTheme.accent(`✓ Saved ${input.path} in file store '${input.storeName}'`));
  }

  public presentFile(file: WaldeFile): void {
    console.log(JSON.stringify({ path: file.path, size: file.size, contentType: file.contentType, modifiedAt: file.modifiedAt }, null, 2));
  }

  public presentFileDownloaded(input: { storeName: string; path: string; destPath: string }): void {
    console.log(CliTheme.accent(`✓ Downloaded ${input.path} from file store '${input.storeName}' to ${input.destPath}`));
  }

  public async requestDeleteConfirmation(input: { storeName: string; path: string }): Promise<boolean> {
    return await this.prompt.confirm(
      `Permanently delete ${input.path} from file store '${input.storeName}'?`,
      false,
      { skipFlag: '--confirm' },
    );
  }

  public presentFileDeleted(input: { storeName: string; path: string }): void {
    console.log(CliTheme.accent(`✓ Deleted ${input.path} from file store '${input.storeName}'`));
  }

  public presentDeletionCancelled(): void {
    console.log(CliTheme.soft('Deletion cancelled.'));
  }

  public presentFileStoreNotFound(input: { storeName: string; siteId: string }): void {
    this.fail(`No file store '${input.storeName}' on site '${input.siteId}'.`);
  }

  public presentFileNotFound(input: { storeName: string; path: string }): void {
    this.fail(`No file at '${input.path}' in file store '${input.storeName}'.`);
  }

  public presentContentTypeRefused(input: { storeName: string; contentType: string }): void {
    this.fail(`File store '${input.storeName}' does not accept content type '${input.contentType}'.`);
  }

  public presentUnknownContentType(filePath: string): void {
    this.fail(`Cannot tell the content type of '${filePath}'; pass --content-type.`);
  }

  public presentFileTooLarge(input: { filePath: string; size: number; storeName: string; maxSizeBytes: number }): void {
    this.fail(`'${input.filePath}' is ${input.size} bytes; file store '${input.storeName}' accepts at most ${input.maxSizeBytes}.`);
  }

  public presentInvalidPath(path: string): void {
    this.fail(`Invalid path '${path}'.`);
  }

  public presentError(message: string): void {
    this.fail(`✗ Error: ${message}`);
  }

  private fail(sentence: string): void {
    console.error(CliTheme.error(sentence));
    process.exitCode = 1;
  }
}
