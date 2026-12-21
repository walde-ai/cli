import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IPromptComponent } from '@/cli/domain/ports/presenters/components/i-prompt-component';
import { FilesPresenterV1, formatFileModified, formatFilesMaxSize } from '../files-presenter-v1';

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;

function plain(lines: string[]): string[] {
  return lines.join('\n').replace(ANSI, '').split('\n').map((line) => line.trimEnd());
}

describe('FilesPresenterV1', () => {
  let out: string[];
  let errors: string[];
  const prompt = { confirm: vi.fn(async () => true) } as unknown as IPromptComponent;
  const presenter = new FilesPresenterV1(prompt);

  beforeEach(() => {
    out = [];
    errors = [];
    process.exitCode = undefined;
    vi.spyOn(console, 'log').mockImplementation((line: string) => { out.push(line); });
    vi.spyOn(console, 'error').mockImplementation((line: string) => { errors.push(line); });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.exitCode = undefined;
  });

  it('prints MAX SIZE in MiB for a multiple of 1,048,576 and in bytes otherwise, and MODIFIED as the UTC minute', () => {
    expect(formatFilesMaxSize(2097152)).toBe('2 MiB');
    expect(formatFilesMaxSize(10485760)).toBe('10 MiB');
    expect(formatFilesMaxSize(1500)).toBe('1500');
    expect(formatFileModified('2026-12-18T10:12:09.000Z')).toBe('2026-12-18 10:12');
  });

  it('prints the stores table and the empty sentence', () => {
    presenter.presentFileStores([
      { name: 'avatars', access: 'public', accept: ['image/png'], maxSizeBytes: 2097152, terminationProtection: true },
      { name: 'contracts', access: 'private', accept: ['*/*'], maxSizeBytes: 10485760, terminationProtection: true },
    ]);
    expect(plain(out)).toEqual([
      'NAME        ACCESS    MAX SIZE   PROTECTED',
      'avatars     public    2 MiB      yes',
      'contracts   private   10 MiB     yes',
    ]);
    out.length = 0;
    presenter.presentFileStores([]);
    expect(plain(out)).toEqual(['No file stores found.']);
  });

  it('prints a page of files, its JSON form, and the empty sentence', () => {
    const page = { items: [{ path: 'users/ada.png', size: 48213, modifiedAt: '2026-12-18T10:12:09.000Z' }], nextCursor: '' };
    presenter.presentFilesPage({ storeName: 'avatars', prefix: 'users/', page, json: false });
    expect(plain(out)).toEqual([
      'PATH            SIZE    MODIFIED',
      'users/ada.png   48213   2026-12-18 10:12',
    ]);
    out.length = 0;
    presenter.presentFilesPage({ storeName: 'avatars', prefix: 'users/', page, json: true });
    expect(JSON.parse(out.join('\n'))).toEqual({ items: page.items, nextCursor: '' });
    out.length = 0;
    presenter.presentFilesPage({ storeName: 'avatars', prefix: 'none/', page: { items: [], nextCursor: '' }, json: false });
    expect(plain(out)).toEqual(['No files under "none/" in file store \'avatars\'.']);
  });

  it('prints the success lines of create, put, get, download and delete', () => {
    presenter.presentFilesCreated({ name: 'Avatars', fileName: 'dev/cloud/src/files/avatars.ts', className: 'Avatars' });
    presenter.presentFileSaved({ storeName: 'avatars', path: 'users/grace.png' });
    presenter.presentFile({ path: 'users/ada.png', size: 48213, contentType: 'image/png', modifiedAt: '2026-12-18T10:12:09.000Z' });
    presenter.presentFileDownloaded({ storeName: 'avatars', path: 'users/ada.png', destPath: './ada.png' });
    presenter.presentFileDeleted({ storeName: 'avatars', path: 'users/grace.png' });
    expect(plain(out)).toEqual([
      "✓ Created file store 'Avatars'",
      '  Store: dev/cloud/src/files/avatars.ts',
      '  Class: Avatars',
      "✓ Saved users/grace.png in file store 'avatars'",
      '{',
      '  "path": "users/ada.png",',
      '  "size": 48213,',
      '  "contentType": "image/png",',
      '  "modifiedAt": "2026-12-18T10:12:09.000Z"',
      '}',
      "✓ Downloaded users/ada.png from file store 'avatars' to ./ada.png",
      "✓ Deleted users/grace.png from file store 'avatars'",
    ]);
    expect(process.exitCode).toBeUndefined();
  });

  it('prints every failure sentence of the table on stderr and exits 1', () => {
    presenter.presentFileStoreNotFound({ storeName: 'photos', siteId: 'site-1' });
    presenter.presentFileNotFound({ storeName: 'avatars', path: 'users/x.png' });
    presenter.presentContentTypeRefused({ storeName: 'avatars', contentType: 'image/gif' });
    presenter.presentUnknownContentType('./data.bin');
    presenter.presentFileTooLarge({ filePath: './big.png', size: 31457280, storeName: 'avatars', maxSizeBytes: 2097152 });
    presenter.presentInvalidPath('../a.png');
    expect(plain(errors)).toEqual([
      "No file store 'photos' on site 'site-1'.",
      "No file at 'users/x.png' in file store 'avatars'.",
      "File store 'avatars' does not accept content type 'image/gif'.",
      "Cannot tell the content type of './data.bin'; pass --content-type.",
      "'./big.png' is 31457280 bytes; file store 'avatars' accepts at most 2097152.",
      "Invalid path '../a.png'.",
    ]);
    expect(out).toEqual([]);
    expect(process.exitCode).toBe(1);
  });
});
