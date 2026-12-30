import { build } from 'esbuild';
import { mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
await mkdir('dist', { recursive: true });
const shared = { bundle: true, legalComments: 'eof', logLevel: 'info' };
await Promise.all([
  build({
    ...shared,
    entryPoints: ['apps/renderer/app.jsx'],
    outfile: 'dist/app.js',
    minify: true,
    jsx: 'automatic',
    target: 'chrome140',
    define: { 'process.env.NODE_ENV': '"production"' },
  }),
  build({
    ...shared,
    entryPoints: ['apps/desktop/main.mjs'],
    outfile: 'dist/main.mjs',
    format: 'esm',
    platform: 'node',
    target: 'node24',
    external: ['electron'],
  }),
  copyFile('node_modules/diff/LICENSE', 'dist/diff-LICENSE.txt'),
  copyFile('apps/desktop/preload.cjs', 'dist/preload.cjs'),
  ...['index.html', 'icon.svg'].map((f) => copyFile('apps/renderer/' + f, 'dist/' + f)),
  writeFile(
    'dist/package.json',
    JSON.stringify({
      name: pkg.name,
      productName: pkg.productName,
      version: pkg.version,
      type: 'module',
      main: 'main.mjs',
    }),
  ),
]);
