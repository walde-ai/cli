import { build } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

// Build without shebang first
const { metafile } = await build({
  entryPoints: ['src/index.ts'],   // CLI entry point
  bundle: true,
  platform: 'node',
  target: 'node18',                // match our target Node version
  format: 'cjs',                   // CommonJS format
  outfile: 'dist/cli.cjs',
  minify: true,
  sourcemap: false,
  external: ['fsevents', 'esbuild'], // keep esbuild external for require.resolve at runtime
  metafile: true,
}).catch(() => process.exit(1));

// Add shebang manually (check if it already exists)
const content = readFileSync('dist/cli.cjs', 'utf8');
if (!content.startsWith('#!/usr/bin/env node')) {
  const withShebang = '#!/usr/bin/env node\n' + content;
  writeFileSync('dist/cli.cjs', withShebang);
}

console.log('Built dist/cli.cjs with shebang');

// The licences of what the bundle contains, for the package that we publish.
// The metafile is not published: tools/scripts/check-licence-notices.mjs
// compares the two (docs/meta/third-party-licences.md). The public repository
// of the CLI has no tools folder, so a build there has no notices.
mkdirSync('build', { recursive: true });
writeFileSync('build/metafile.json', JSON.stringify(metafile));
const shared = new URL('../../tools/scripts/lib/bundle-notices.mjs', import.meta.url);
if (existsSync(shared)) {
  const { noticesOf } = await import(shared.href);
  writeFileSync('dist/THIRD_PARTY_NOTICES.txt', noticesOf(metafile, { base: process.cwd(), file: 'cli.cjs' }));
} else {
  console.warn('No licence notices written: this build cannot be published');
}
