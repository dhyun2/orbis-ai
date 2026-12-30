import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const protectedDirs = new Set([
  'node_modules',
  'dist',
  'build',
  'temp',
  'library',
  'obj',
  'logs',
  'packagescache',
  'usersettings',
  'builds',
  'vendor',
  'coverage',
  'release',
  'bin',
  '__pycache__',
]);
const isPrivate = (name: string) =>
  name.startsWith('.') ||
  /^(?:credentials?|secret|tokens?|auth)(?:\.|$)|\.(?:pem|p12|pfx|key|keystore|jks|sqlite|db)$/i.test(
    name,
  );
export const allowedName = (name: string) =>
  !!name &&
  ![...name].some((c) => c.charCodeAt(0) < 32) &&
  !isPrivate(name) &&
  !protectedDirs.has(name.toLowerCase()) &&
  !/[\\/:*?"<>|]|[ .]$/.test(name) &&
  !/^(?:con|nul|aux|prn|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
export const roleGroups = {
  design: ['art_director', 'ux_designer', 'audio_director'],
  gameplay: ['unity_engineer'],
  marketing: ['marketing_lead'],
  integration: ['integrator'],
  story: ['story_writer'],
};
export const titles = {
  design: '디자인',
  gameplay: '게임 로직',
  marketing: '마케팅',
  story: '스토리',
  integration: '통합',
};
const assets = 'Unity/Assets/';
const defaultRoot = assets + 'Game';
const directory = (path: string) => lstatSync(path, { throwIfNoEntry: false })?.isDirectory();

// Discover once from the registered source. A worker cannot acquire a new
// boundary by adding markers to a candidate or by introducing a second root.
export function unityRoot(p: { path: string }) {
  try {
    const dir = join(p.path, 'Unity', 'Assets');
    if (!directory(p.path) || !directory(join(p.path, 'Unity')) || !directory(dir)) return '';
    let root = '';
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !allowedName(entry.name)) continue;
      const path = join(dir, entry.name);
      if (!directory(path) || !directory(join(path, 'Gameplay')) || !directory(join(path, 'Design')))
        continue;
      const contract = lstatSync(join(path, 'Contracts.cs'), { throwIfNoEntry: false });
      if (!contract?.isFile() || contract.nlink !== 1) continue;
      if (root) return '';
      root = assets + entry.name;
    }
    return root;
  } catch {
    return '';
  }
}

const sharedScopes = {
  story: ['story'],
  marketing: ['marketing'],
  gameplay: [
    'gameplay',
    'Unity/Tools/Ledger',
    'Unity/Checks/Combat',
    'Unity/Checks/Ledger',
    'Unity/Checks/Journey',
  ],
  design: ['design', 'art', 'Unity/Tools/Menus', 'Unity/Checks/Design'],
};
const assetScopes: Record<string, string[]> = {
  story: ['Story'],
  gameplay: ['Gameplay', 'Resources/Ledger'],
  design: ['Design', 'Resources/Art', 'Resources/Effects', 'Resources/Rigs', 'Resources/Menus'],
};
export function unityPath(path: string, root = defaultRoot) {
  return root && path.startsWith(root + '/') ? path.slice(root.length + 1) : '';
}
export function scopes(root = defaultRoot) {
  return Object.fromEntries(
    Object.entries(sharedScopes).map(([owner, dirs]) => [
      owner,
      root ? [...dirs, ...(assetScopes[owner] ?? []).map((d) => root + '/' + d)] : dirs,
    ]),
  );
}
const designFiles = new Set([
  'preview/breach-actors.js',
  'preview/raid-3d-beasts.js',
  'preview/raid-3d-terrain.js',
  'preview/combat-poses.js',
  'preview/fracture.js',
  'preview/cloud-icon.svg',
  'Unity/Tools/bake_rigs.cjs',
  'Unity/Tools/import_art.py',
]);
export const within = (path: string, root: string) => path === root || path.startsWith(root + '/');
export const gameRoot = (p: { path: string }) =>
  existsSync(join(p.path, 'tools/roles.py')) && existsSync(join(p.path, 'tools/studio.py'));
export function gameOwner(input: string, root?: string): keyof typeof roleGroups {
  const path = input.startsWith('Unity/') ? input.replace(/\.meta$/, '') : input;
  const local = unityPath(path, root);
  if (local) {
    for (const [id, dirs] of Object.entries(assetScopes))
      if (dirs.some((d) => within(local, d))) return id as keyof typeof roleGroups;
    if (local === 'Resources/body.ttf' || local === 'Resources/heading.ttf') return 'design';
  }
  for (const [id, dirs] of Object.entries(sharedScopes))
    if (dirs.some((d) => within(path, d))) return id as keyof typeof roleGroups;
  if (designFiles.has(path)) return 'design';
  if (path === 'tools/cloud_rivals.py' || /^tools\/bench_cloud_.*\.js$/.test(path)) return 'gameplay';
  const m = path.match(/^tools\/check_cloud_(.+)\.(py|js)$/);
  if (m && m[1] !== 'book')
    return m[2] === 'py' ||
      /^(clan_rig|motion|paint|rig_paths|terrain|transition|weapons_rig|descent)$/.test(m[1])
      ? 'design'
      : 'gameplay';
  return 'integration';
}
