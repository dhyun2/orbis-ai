import { build, transform, type Plugin, type BuildOptions } from 'esbuild';
import { mkdir, copyFile, writeFile, readFile, rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
await mkdir('dist', { recursive: true });
await rm('dist/chunks', { recursive: true, force: true });
const shared = { bundle: true, legalComments: 'eof', logLevel: 'warning' } satisfies BuildOptions;
// esbuild normally merges dynamic sheets into app.css. Keep self-contained
// viewers with their lazy modules. Electron loads these trusted, bundled styles
// once per module, synchronously before the first render of that viewer.
const viewerStyles: Plugin = {
  name: 'viewer-styles',
  setup(builder) {
    builder.onLoad(
      {
        filter:
          /\/(?:meeting-peek|chat-delivery|image-gallery|gallery|manuscripts|direct|plaza-map)\.css$/,
      },
      async ({ path }) => {
        const { code } = await transform(await readFile(path, 'utf8'), {
          loader: 'css',
          minify: true,
          target: 'chrome140',
        });
        return {
          loader: 'js',
          contents: `const sheet=new CSSStyleSheet();sheet.replaceSync(${JSON.stringify(code)});document.adoptedStyleSheets.push(sheet)`,
        };
      },
    );
  },
};
const [ui] = await Promise.all([
  build({
    ...shared,
    entryPoints: ['apps/renderer/app.tsx'],
    outdir: 'dist',
    chunkNames: 'chunks/[name]-[hash]',
    splitting: true,
    plugins: [viewerStyles],
    metafile: true,
    format: 'esm',
    minify: true,
    jsx: 'automatic',
    target: 'chrome140',
    define: { 'process.env.NODE_ENV': '"production"' },
  }),
  build({
    ...shared,
    entryPoints: ['apps/desktop/main.ts'],
    outfile: 'dist/main.mjs',
    minify: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
    external: ['electron'],
  }),
  build({
    ...shared,
    entryPoints: ['apps/desktop/preload.ts'],
    outfile: 'dist/preload.cjs',
    format: 'cjs',
    platform: 'node',
    target: 'node24',
    external: ['electron'],
  }),
  copyFile('node_modules/diff/LICENSE', 'dist/diff-LICENSE.txt'),
  copyFile('apps/renderer/icon.svg', 'dist/icon.svg'),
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
// Count every transitive eager import, not just the entry stub.
const outputs = ui.metafile.outputs;
const eager = new Set<string>();
function walk(file: string) {
  if (eager.has(file)) return;
  eager.add(file);
  for (const dep of outputs[file].imports)
    if (!dep.external && dep.kind !== 'dynamic-import') walk(dep.path);
}
walk('dist/app.js');
// All eager modules are fetched from the app bundle in parallel. Never prefetch optional screens.
const shell = await readFile('apps/renderer/index.html', 'utf8');
const preloads = [...eager]
  .filter((file) => file !== 'dist/app.js')
  .map((file) => '<link rel="modulepreload" href="./' + file.slice('dist/'.length) + '" />');
await writeFile('dist/index.html', shell.replace('<!-- initial modules -->', preloads.join('\n    ')));

const files = Object.keys(outputs).filter((f) => f.endsWith('.js'));
const total = files.reduce((n, f) => n + outputs[f].bytes, 0);
let bytes = 0,
  gzip = 0;
for (const file of eager) {
  bytes += outputs[file].bytes;
  gzip += gzipSync(await readFile(file)).length;
  for (const source of Object.keys(outputs[file].inputs)) {
    if (/node_modules\/(three|react-markdown|zod)\/|\/(Manuscripts|Diorama)\.tsx?$/.test(source))
      throw Error('초기 화면에서 지연 로딩이 필요한 모듈 ' + source);
  }
}
const report = {
  mainBytes: (await readFile('dist/main.mjs')).length,
  eagerBytes: bytes,
  gzipBytes: gzip,
  cssBytes: outputs['dist/app.css'].bytes,
  allJsBytes: total,
  initial: [...eager],
  lazy: files.filter((f) => !eager.has(f)),
};
console.log(
  '렌더러 JS',
  bytes,
  'B · gzip',
  gzip,
  'B · CSS',
  report.cssBytes,
  'B · 지연 모듈',
  report.lazy.length,
);
await writeFile('dist/bundle.json', JSON.stringify(report, null, 2));
if (report.mainBytes > 350000 || bytes > 420000 || gzip > 145000 || report.cssBytes > 135000)
  throw Error('초기 화면 번들 예산 초과');
