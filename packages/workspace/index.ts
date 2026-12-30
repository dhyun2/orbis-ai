import type { WorkspaceRole, Workspace, ProjectScope, ScopedWrite, ScopedInput } from './types.ts';
export type {
  WorkspaceRole,
  Workspace,
  ProjectScope,
  WorktreePlan,
  ChangeFile,
  Changes,
  Quality,
  QualityCheck,
} from './types.ts';
import { check, ownershipIndex } from '@studio/contracts';
import { existsSync, realpathSync, statSync, lstatSync } from 'node:fs';
import {
  opendir,
  open,
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  lstat,
  rm,
  rename,
} from 'node:fs/promises';
import { join, relative, sep, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { gameRoot, gameOwner, roleGroups, allowedName, titles, scopes, within } from './ownership.ts';
export { gameRoot, gameOwner, allowedName };
export { unityRoot } from './ownership.ts';
export { readArtifact } from './artifacts.ts';
export { local as localFolder };
function local(root: string, path: string, directory = true) {
  check(typeof path === 'string' && path.length < 1800, '잘못된 경로입니다.');
  let file = root;
  check(realpathSync(root) === root, '프로젝트 경로가 변경됐습니다.');
  for (const part of path ? path.split('/') : []) {
    check(allowedName(part), '보호되거나 유효하지 않은 경로입니다.');
    file = join(file, part);
    check(
      !lstatSync(file).isSymbolicLink() && realpathSync(file) === file,
      '링크와 대체 경로를 사용할 수 없습니다.',
    );
  }
  const st = statSync(file);
  check(
    directory ? st.isDirectory() : st.isFile() && st.nlink === 1,
    '일반 파일과 폴더만 선택할 수 있습니다.',
  );
  return file;
}
function ownersFor(p: Workspace, game: boolean) {
  if (!game)
    return ownershipIndex(
      (p.bindings ?? []).map((b) => ({ path: b.path, ids: [b.id] })),
      [...p.roles, ...p.custom],
    );
  return (path: string) => {
    const key = gameOwner(path, p.unityRoot);
    return {
      label: titles[key],
      owners: roleGroups[key],
      mixed: [
        'Unity',
        'Unity/Tools',
        'Unity/Checks',
        'Unity/Assets',
        ...(p.unityRoot ? [p.unityRoot, p.unityRoot + '/Resources'] : []),
        'tools',
        'preview',
      ].includes(path),
    };
  };
}
export function bind(p: Workspace, path: string, id?: string) {
  check(!gameRoot(p) && !p.guard, '게임은 저장소에 정의된 역할 경계를 따릅니다.');
  check(path, '하위 폴더를 선택하세요.');
  local(p.path, path);
  const other = (p.bindings || []).filter((b) => b.path !== path);
  if (id) {
    check(
      [...p.roles, ...p.custom].some((r) => r.id === id && r.canWrite),
      '편집 가능한 직원을 선택하세요.',
    );
    check(
      !other.some((b) => within(path, b.path) || within(b.path, path)),
      '이미 지정된 상위 또는 하위 경계와 겹칩니다.',
    );
    check(
      !other.some((b) => b.id === id),
      '한 직원에게는 폴더 하나만 지정할 수 있습니다. 기존 담당 연결을 먼저 해제하세요.',
    );
    other.push({ path, id });
  }
  p.bindings = other;
}
export function scopeList(p: ProjectScope) {
  if (gameRoot(p))
    return [
      ...Object.entries(scopes(p.unityRoot)).flatMap(([group, dirs]) =>
        dirs.map((path) => ({ path, ids: roleGroups[group as keyof typeof roleGroups] })),
      ),
      ...[
        ...(p.unityRoot ? [p.unityRoot + '/Editor', p.unityRoot + '/Settings'] : []),
        'Unity/ProjectSettings',
        'Unity/Packages',
        'docs',
        'output',
      ].map((path) => ({ path, ids: ['integrator'] })),
    ].filter((x) => existsSync(join(p.path, x.path)));
  return (p.bindings || []).map((b) => ({ path: b.path, ids: [b.id] }));
}
export async function tree(p: Workspace, path = '', offset = 0) {
  const file = local(p.path, path);
  const game = gameRoot(p);
  const assigned = ownersFor(p, game);
  const list = [];
  check(Number.isSafeInteger(offset) && offset >= 0 && offset <= 50000, '잘못된 페이지입니다.');
  for await (const entry of await opendir(file)) {
    if (!allowedName(entry.name) || entry.isSymbolicLink() || !(entry.isFile() || entry.isDirectory()))
      continue;
    const key = path ? path + '/' + entry.name : entry.name;
    list.push({ name: entry.name, path: key, folder: entry.isDirectory() });
    check(list.length <= 50000, '항목이 너무 많습니다.');
  }
  list.sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, 'ko'));
  return {
    game,
    total: list.length,
    entries: list.slice(offset, offset + 120).map((e) => ({ ...e, ...assigned(e.path) })),
  };
}
const textExt = new Set(
  'md txt json yaml yml js mjs cjs ts tsx jsx py cs css xml html htm sh swift toml csv dart java go rs kt lua log shader hlsl'.split(
    ' ',
  ),
);
export async function preview(p: ProjectScope, path: string) {
  const file = local(p.path, path, false);
  check(textExt.has(extname(file).slice(1).toLowerCase()), '텍스트 자료만 미리 볼 수 있습니다.');
  const handle = await open(file, 'r');
  try {
    const buf = Buffer.alloc(49152);
    const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
    check(!buf.subarray(0, bytesRead).includes(0), '바이너리 자료입니다.');
    return {
      path,
      text: buf.toString('utf8', 0, bytesRead),
      partial: (await handle.stat()).size > bytesRead,
    };
  } finally {
    await handle.close();
  }
}
export function validateScope(p: ProjectScope, role: WorkspaceRole | undefined, path: string) {
  check(
    role?.canWrite && role.provider !== 'claude' && !p.guard,
    '읽기 전용 직원 또는 프로젝트입니다.',
  );
  if (p.writerSourceId)
    check(
      typeof path === 'string' && /^(원고|설정)(\/|$)/.test(path),
      '작가실은 원고 또는 설정 폴더를 지정하세요.',
    );
  check(path, '담당 폴더를 선택하세요.');
  check(
    path && scopeList(p).some((b) => b.path === path && b.ids.includes(role.id)),
    '배정된 작업 경계 밖의 편집은 허용되지 않습니다.',
  );
  local(p.path, path);
}
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
async function scan(root: string, clone?: string) {
  const files = new Map<string, { hash: string; mode: number }>();
  let bytes = 0,
    walked = 0;
  async function visit(folder: string): Promise<void> {
    for await (const e of await opendir(folder)) {
      check(++walked <= 4500, '편집 범위가 너무 큽니다. 더 작은 폴더를 배정하세요.');
      check(
        allowedName(e.name) && !e.isSymbolicLink(),
        '보호 파일이나 링크가 있는 폴더는 분리해서 편집하세요.',
      );
      const src = join(folder, e.name),
        key = relative(root, src).split(sep).join('/');
      if (e.isDirectory()) {
        if (clone) await mkdir(join(clone, key));
        await visit(src);
        continue;
      }
      const st = await lstat(src);
      check(
        st.isFile() && st.nlink === 1 && (bytes += st.size) <= 96 * 1024 * 1024,
        '일반 파일 96MB 이내로 작업 범위를 나누세요.',
      );
      const content = await readFile(src);
      files.set(key, { hash: hash(content), mode: st.mode & 0o777 });
      if (clone) await writeFile(join(clone, key), content, { flag: 'wx', mode: st.mode & 0o777 });
    }
  }
  await visit(root);
  return files;
}
// Scoped writes run on a detached copy. Only validated files can be published.
export async function runScoped<Options extends ScopedInput, Result extends { report: string }>(
  p: Workspace,
  role: WorkspaceRole,
  path: string,
  run: (options: Options & { cwd: string }) => Promise<Result>,
  options: Options,
  writer?: ScopedWrite,
) {
  validateScope(p, role, path);
  if (p.writerSourceId) {
    check(writer?.verify && writer?.publish, '원고 기록 기능을 확인하세요.');
    writer.verify();
  }

  const root = local(p.path, path),
    temp = realpathSync(await mkdtemp(join(tmpdir(), 'ai-studio-edit-')));
  try {
    const before = await scan(root, temp);
    options.signal?.throwIfAborted();
    const result = await run({
      ...options,
      cwd: temp,
      prompt:
        options.prompt +
        '\n작업 범위는 ' +
        (options.deskLabel || path) +
        '의 임시 사본이다. 현재 폴더 안에서만 수정하고 파일을 삭제하지 마라. 원본 위치나 상위 폴더에서 작업하지 마라.' +
        (writer ? '\n작가실 원고와 설정은 각 2 MiB 이내의 UTF-8 .md 또는 .txt 파일로만 작성한다.' : ''),
    });
    options.signal?.throwIfAborted();
    check(result.report?.trim(), '보고서가 없어 변경을 적용하지 않았습니다.');
    writer?.verify();
    validateScope(p, role, path);
    const after = await scan(temp),
      current = await scan(root);
    for (const [key, old] of before)
      check(
        after.has(key) && current.get(key)?.hash === old.hash,
        '삭제 또는 원본 변경 감지. 결과를 반영하지 않았습니다.',
      );
    const diff = [...after].filter(([key, v]) => before.get(key)?.hash !== v.hash);
    const assigned = ownersFor(p, gameRoot(p));
    for (const [key] of diff) {
      if (writer) check(/\.(md|txt)$/i.test(key), '작가실은 .md, .txt 원고만 편집할 수 있습니다.');
      const assignedTo = assigned(path + '/' + key);
      check(
        assignedTo.owners.includes(role.id) && (!current.has(key) || before.has(key)),
        '담당 범위 또는 기존 파일과 충돌합니다.',
      );
    }
    for (const [key, file] of diff) {
      options.signal?.throwIfAborted();
      writer?.verify();
      const dest = join(root, key),
        parts = key.split('/');
      parts.pop();
      let parent = root;
      for (const part of parts) {
        parent = join(parent, part);
        if (!existsSync(parent)) await mkdir(parent);
        check(
          !lstatSync(parent).isSymbolicLink() && realpathSync(parent) === parent,
          '편집 경로가 변경됐습니다.',
        );
      }
      const data = await readFile(local(temp, key, false));
      check(hash(data) === file.hash, '작업 사본이 변경됐습니다.');
      if (writer) {
        options.signal?.throwIfAborted();
        writer.publish(path + '/' + key, data, before.get(key)?.hash);
        continue;
      }
      const prior = before.get(key);
      if (!prior) {
        await writeFile(dest, data, { flag: 'wx' });
        continue;
      }
      check(
        hash(await readFile(local(root, key, false))) === prior.hash,
        '원본 변경을 발견해 적용을 중지했습니다.',
      );
      const stage = dest + '.' + randomUUID() + '.tmp';
      await writeFile(stage, data, { flag: 'wx', mode: prior.mode });
      try {
        await rename(stage, dest);
      } finally {
        await rm(stage, { force: true });
      }
    }
    const boundaryNote =
      '\n\n### 편집 경계 검사\n' +
      (options.deskLabel || path) +
      ' 안에서 ' +
      diff.length +
      '개 파일 반영';
    return {
      ...result,
      originalReport: result.report,
      changedFiles: diff.map(([key]) => key),
      boundaryNote,
      report: result.report + boundaryNote,
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export { developerArea, ownsFile, runQuality } from './quality.ts';
export { prepareTrees, combineTrees, verifyTrees, mergeTrees, cleanTrees } from './worktrees.ts';
