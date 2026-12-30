import type { StudioRequest } from '@studio/contracts/ipc';
import type { Studio } from '@studio/engine';
import { dialog, shell, type BrowserWindow } from 'electron';
import { basename } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { check, reportLink } from '@studio/contracts';

// Never take a path or browser URL directly from renderer IPC.
export async function artifact(
  studio: Studio,
  win: BrowserWindow,
  d: Extract<StudioRequest, { action: 'artifact' | 'openDesk' }>,
) {
  const p = studio.project(d.projectId);
  if (d.action === 'openDesk') {
    const role = [...p.roles, ...p.custom].find((r) => r.id === d.roleId);
    check(role, '직원을 확인하세요.');
    const { root } = studio.desk(p, role);
    check(!(await shell.openPath(root)), '폴더를 열지 못했습니다.');
    return {};
  }
  const record = studio.tasks.find((t) => t.id === d.id && t.projectId === p.id && !t.control);
  const run = record?.runs.find((r) => r.version === d.version);
  const item = Number.isSafeInteger(d.index) && run?.items?.[d.index];
  check(record && run && item && !item.error, '보고서의 결과물을 확인하세요.');
  if (d.op === 'open') {
    const url = item.type === 'link' && reportLink(item.url);
    check(url, '유효한 웹 주소가 아닙니다.');
    await shell.openExternal(url);
    return {};
  }
  if (d.op === 'preview') {
    const preview = studio.reports.get(record.id, run.version, d.index);
    check(preview, '미리 볼 수 없는 파일입니다.');
    return preview;
  }
  check(d.op === 'export' && item.path, '저장할 파일을 확인하세요.');
  const data = studio.reports.raw(record.id, run.version, d.index);
  check(data, '보관된 파일이 없습니다.');
  const result = await dialog.showSaveDialog(win, {
    title: '결과물 사본 저장',
    defaultPath: basename(item.path),
  });
  if (result.canceled || !result.filePath) return { cancelled: true };
  await writeFile(result.filePath, data, { flag: 'wx', mode: 0o600 }).catch((e) => {
    check(
      false,
      e.code === 'EEXIST'
        ? '이미 있는 파일입니다. 새 이름으로 저장하세요.'
        : '파일을 저장할 수 없습니다.',
    );
  });
  return {};
}
