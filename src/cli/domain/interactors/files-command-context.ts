import * as path from 'path';

import { validateFilePath } from '@walde.ai/sdk';
import type { CredentialsProvider, SiteFileStore, WaldeAdmin, WorkspaceConfigRepo } from '@walde.ai/sdk';

import { ResolveTarget } from '@/cli/domain/interactors/resolve-target';
import { ILoadConfig } from '@/cli/domain/ports/in/i-load-config';
import type { IFilesPresenter } from '@/cli/domain/ports/presenters/i-files-presenter';
import { resolveStoreCommandContext } from './store-command-context';

/** What every `walde files` command against a site needs to resolve it. */
export interface FilesCommandDependencies {
  readonly credentialsProvider: CredentialsProvider;
  readonly presenter: IFilesPresenter;
  readonly workspaceConfigRepo: WorkspaceConfigRepo;
  readonly resolveTarget: ResolveTarget;
  readonly configLoader: ILoadConfig;
}

export interface FilesCommandContext {
  readonly siteId: string;
  readonly walde: WaldeAdmin;
}

/** The site a `walde files` command acts on, from `--site-id` or the workspace and `--target`, as the store commands resolve it. */
export async function resolveFilesCommandContext(
  dependencies: FilesCommandDependencies,
  options: { siteId?: string; target?: string },
): Promise<FilesCommandContext> {
  return await resolveStoreCommandContext({
    credentialsProvider: dependencies.credentialsProvider,
    workspaceConfigRepo: dependencies.workspaceConfigRepo,
    resolveTarget: dependencies.resolveTarget,
    configLoader: dependencies.configLoader,
    siteId: options.siteId,
    target: options.target,
  });
}

/** The prefixes of the admin API's file store errors the commands turn into their own sentences. */
export const FILES_ERROR_PREFIX = Object.freeze({
  storeNotFound: 'files/not-found:',
  fileNotFound: 'files/file-not-found:',
  contentTypeRefused: 'files/content-type-refused:',
  invalidPath: 'files/invalid-path:',
});

/** Find one file store of the site by name, from the site's list. */
export async function findFileStore(input: {
  walde: WaldeAdmin;
  siteId: string;
  storeName: string;
}): Promise<{ kind: 'found'; store: SiteFileStore } | { kind: 'not-found' } | { kind: 'error'; message: string }> {
  const listed = await input.walde.site({ id: input.siteId }).files().list().resolve();
  if (listed.isErr()) {
    return { kind: 'error', message: listed.unwrapErr() };
  }
  const store = listed.unwrap().find((entry): boolean => entry.name === input.storeName);
  return store === undefined ? { kind: 'not-found' } : { kind: 'found', store };
}

/** Whether `filePath` follows the path rule of a file store. */
export function isValidFilePath(filePath: string): boolean {
  try {
    validateFilePath('', filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * The content types `walde files put` derives from a file's extension. A
 * file with any other extension needs `--content-type`.
 */
export const FILE_EXTENSION_CONTENT_TYPES: Readonly<Record<string, string>> = Object.freeze({
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.oga': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.aac': 'audio/aac',
  '.amr': 'audio/amr',
  '.flac': 'audio/flac',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.zip': 'application/zip',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.xml': 'application/xml',
  '.md': 'text/markdown',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.gz': 'application/gzip',
  '.tar': 'application/x-tar',
});

/** The content type of a file from its extension, case ignored, or `null` when the table does not hold it. */
export function contentTypeOfFile(filePath: string): string | null {
  return FILE_EXTENSION_CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? null;
}
