import type { Folder } from '@studio/contracts';
import type { Workspace } from '@studio/workspace';
import type { EngineProject, AgentRole } from './domain.ts';
import { realpathSync, lstatSync, mkdirSync } from 'node:fs';
import { join, dirname, basename, resolve, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { check } from '@studio/contracts';
import { localFolder } from '@studio/workspace';
import { verifyWriter } from './manuscripts.ts';

export const folderBase = (file: string) => join(realpathSync(dirname(resolve(file))), 'workspaces');
const suffix = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);

// Unassigned staff write to a separate app-managed folder, including game staff.
// A bound editor has just one folder. Never infer edit access from a path supplied by a prompt.
export function deskFolder(
  base: string,
  p: EngineProject,
  role: Pick<AgentRole, 'id' | 'name' | 'custom'> | undefined,
  create = true,
  submission?: { id: string; version: number },
): Folder {
  check(
    role?.id && [...p.roles, ...p.custom].some((r) => r.id === role.id),
    '등록된 직원을 선택하세요.',
  );
  const bindings =
    submission || p.guard || p.game ? [] : (p.bindings || []).filter((b) => b.id === role.id);
  const scope = bindings[0]?.path || '';
  if (scope) {
    if (create) {
      if (p.writerSourceId) verifyWriter(p);
      check(bindings.length === 1, '이 직원의 기존 담당 폴더를 하나로 정리하세요.');
      return { root: localFolder(p.path, scope), scope };
    }
    return { root: join(p.path, scope), scope };
  }
  const short = (role.custom ? role.name : role.id)
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .slice(0, 38)
    .toWellFormed();
  const dirs = [basename(base), suffix(p.id), (short || 'staff') + '-' + suffix(role.id)];
  // Automatic image jobs never touch a bound project folder or reuse a
  // previous submission, even when the agent reports the same file name.
  if (submission) dirs.push('report-' + suffix(submission.id) + '-' + submission.version);
  let root = dirname(base);
  for (const dir of dirs) {
    root = join(root, dir);
    if (create) {
      const entry = lstatSync(root, { throwIfNoEntry: false });
      if (!entry) mkdirSync(root, { mode: 0o700 });
      check(
        lstatSync(root).isDirectory() && realpathSync(root) === root,
        '개인 작업 폴더의 경로가 바뀌었습니다.',
      );
    }
  }
  if (create)
    check(
      root !== p.path && !p.path.startsWith(root + sep) && !root.startsWith(p.path + sep),
      '개인 폴더와 프로젝트가 겹칩니다.',
    );
  return { root, scope: '' };
}
export function scopedProject(
  p: EngineProject,
  role: AgentRole,
  desk: Folder,
): { p: Workspace; path: string } {
  if (desk.scope) return { p, path: desk.scope };
  const path = basename(desk.root);
  return {
    p: { path: dirname(desk.root), roles: [role], custom: [], bindings: [{ path, id: role.id }] },
    path,
  };
}
