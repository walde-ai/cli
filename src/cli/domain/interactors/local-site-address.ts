import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

/** The file that the local cloud API server reads `this.context.site.url` from. The SDK holds the same path in `local-task-site.ts`. */
const LOCAL_SITE_URL_FILE = path.join('.walde', 'site-url');

const COLORS = /\u001b\[[0-9;]*m/g;
const VITE_LOCAL_LINE = /^\W*Local:\s+(https?:\/\/\S+)$/;

/**
 * The address in the line `➜  Local:   http://localhost:5173/` that Vite
 * prints once it serves the pages, without the slash at its end; null for
 * every other line. A base path stays part of the address.
 */
export function viteAddressOf(line: string): string | null {
  const [, address] = VITE_LOCAL_LINE.exec(line.replace(COLORS, '').trim()) ?? [];
  return address === undefined ? null : address.replace(/\/+$/, '');
}

/** The address of the site under `walde dev`, which the tasks read while Vite runs. */
export class LocalSiteAddress {
  private readonly file: string;

  constructor(cloudDirectory: string) {
    this.file = path.join(cloudDirectory, LOCAL_SITE_URL_FILE);
  }

  /** Forgets the address of an earlier `walde dev`, whose port may be another one. */
  clear(): void {
    rmSync(this.file, { force: true });
  }

  write(address: string): void {
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(this.file, `${address}\n`, 'utf8');
  }
}
