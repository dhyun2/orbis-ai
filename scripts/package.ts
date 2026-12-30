import { packager } from '@electron/packager';
import { execFileSync } from 'node:child_process';
import { readdir, copyFile, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

if (process.platform !== 'darwin') {
  throw new Error('macOS에서 서명과 아이콘 생성을 포함한 세 가지 배포본을 만듭니다.');
}

const root = resolve(import.meta.dirname, '..');
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const name = manifest.productName;
const electronVersion = manifest.devDependencies.electron;
const out = join(root, 'release');
const targets = [
  ['darwin', 'arm64'],
  ['darwin', 'x64'],
  ['win32', 'x64'],
] as const;

// Only the bundled runtime belongs in app.asar. Do not copy project files, logs,
// databases, credentials, source maps or dependencies from the workspace.
async function stage(dir: string) {
  await mkdir(dir);
  await mkdir(join(dir, 'chunks'));
  const chunks = await readdir(join(root, 'dist', 'chunks'));
  for (const name of chunks) {
    if (!/^[a-zA-Z0-9_-]+\.js$/.test(name)) continue;
    const source = join(root, 'dist', 'chunks', name);
    if (!(await lstat(source)).isFile()) throw Error('잘못된 모듈 ' + name);
    await copyFile(source, join(dir, 'chunks', name));
  }
  for (const file of [
    'package.json',
    'index.html',
    'main.mjs',
    'preload.cjs',
    'app.js',
    'app.css',
    'icon.svg',
    'diff-LICENSE.txt',
  ]) {
    const source = join(root, 'dist', file);
    if (!(await lstat(source)).isFile()) throw new Error('배포 파일을 확인하세요. ' + file);
    await copyFile(source, join(dir, file));
  }
}

// A Windows ICO directory can point directly to PNG frames at each resolution.
function windowsIcon(frames: Buffer[]) {
  const header = Buffer.alloc(6 + 16 * frames.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = header.length;
  for (const [i, png] of frames.entries()) {
    const entry = 6 + i * 16;
    header[entry] = png.readUInt32BE(16) % 256;
    header[entry + 1] = png.readUInt32BE(20) % 256;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  }
  return Buffer.concat([header, ...frames]);
}

async function icons(temp: string) {
  const source = await readFile(join(root, 'apps/renderer/icon.svg'), 'utf8');
  const svg = join(temp, 'art.svg');
  const set = join(temp, 'Studio.iconset');
  const base = join(temp, 'Studio');
  await mkdir(set);
  // Give the viewBox explicit dimensions so ImageIO renders the vector at 1024 px.
  await writeFile(
    svg,
    source.replace(/<svg\b[^>]*>/, (tag) =>
      tag
        .replace(/\s(?:width|height)=["'][^"']*["']/g, '')
        .replace('<svg', '<svg width="1024" height="1024"'),
    ),
  );
  const raster = (size: number) => join(temp, size + '.png');
  for (const size of [1024, 512, 256, 128, 64, 48, 32, 16]) {
    execFileSync('/usr/bin/sips', [
      '-s',
      'format',
      'png',
      '-z',
      String(size),
      String(size),
      size === 1024 ? svg : raster(1024),
      '--out',
      raster(size),
    ]);
  }
  for (const size of [16, 32, 128, 256, 512]) {
    await copyFile(raster(size), join(set, 'icon_' + size + 'x' + size + '.png'));
    await copyFile(raster(size * 2), join(set, 'icon_' + size + 'x' + size + '@2x.png'));
  }
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', set, '-o', base + '.icns']);
  const frames = await Promise.all([16, 32, 48, 64, 128, 256].map((size) => readFile(raster(size))));
  await writeFile(base + '.ico', windowsIcon(frames));
  return base;
}

const temp = await mkdtemp(join(tmpdir(), 'ai-studio-package-'));
try {
  const dir = join(temp, 'app');
  await stage(dir);
  const icon = await icons(temp);
  for (const [platform, arch] of targets) {
    if (process.argv[2] && process.argv[2] !== platform) continue;
    const mac = platform === 'darwin';
    const [bundle] = await packager({
      name,
      dir,
      out,
      platform,
      arch,
      electronVersion,
      appBundleId: 'local.ai-studio.desktop',
      appVersion: manifest.version,
      win32metadata: { CompanyName: name, ProductName: name, FileDescription: name },
      icon: icon + (mac ? '.icns' : '.ico'),
      asar: true,
      prune: false,
      overwrite: true,
      tmpdir: temp,
    });
    if (!bundle) throw new Error('배포본을 만들지 못했습니다. ' + platform + '-' + arch);
    const app = mac ? join(bundle, name + '.app') : bundle;
    if (mac) {
      execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', '--timestamp=none', app]);
      execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]);
    }
    console.log('패키지 생성 완료  ' + app);
    const zip = join(out, basename(bundle) + '.zip');
    execFileSync('/usr/bin/ditto', ['-c', '-k', '--norsrc', '--keepParent', app, zip]);
    console.log('압축 완료  ' + zip);
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
