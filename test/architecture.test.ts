import test from 'node:test';
import assert from 'node:assert/strict';
import { violations } from '../scripts/layers.ts';
import { parseRequest } from '@studio/contracts/ipc';
import { ownershipIndex } from '@studio/contracts';

test('공개 진입점만 허용하고 선언이 빠지거나 상위로 거슬러 올라가는 import를 막는다', () => {
  const inspect = (code: string) =>
    violations(
      'renderer',
      'example.ts',
      code,
      new Set(['@studio/contracts', '@studio/office', 'zustand']),
    );
  assert.deepEqual(
    inspect(`
    import type { StudioRequest } from '@studio/contracts/ipc';
    import {createStore} from 'zustand/vanilla';
    export {Avatar} from '@studio/office';
    const view=import('./Home.tsx');
 `),
    [],
  );
  for (const source of [
    "import '../../other/index.ts'",
    "import type {Studio} from '@studio/engine'",
    "type Stats = import('node:fs').Stats",
    'const mod = import(name)',
    "const fs = require('fs')",
    "import ipc = require('electron')",
    "export * from '@studio/desktop'",
    "export {f} from '@studio/office/private'",
    "import('react-markdown')",
    "import('./../escape.ts')",
  ])
    assert.ok(inspect(source).length, source);
  assert.equal(violations('contracts', 'model.ts', "import 'react'").length, 1);
  assert.equal(violations('office', 'view.ts', "import '@studio/renderer'").length, 1);
  assert.equal(violations('engine', 'worker.ts', "import 'electron'").length, 1);
});

test('IPC 명령은 알 수 없는 필드를 제거하고 잘못된 형식과 초과 입력을 차단한다', () => {
  const reg = { action: 'register', path: '/example', importRoles: false };
  assert.deepEqual(parseRequest({ ...reg, canWrite: true, provider: 'claude', guard: false }), reg);
  const base = { projectId: 'p', roleId: 'r', id: 'id' };
  for (const bad of [
    null,
    {},
    { action: 'unknown' },
    { ...reg, importRoles: 'false' },
    { ...reg, path: '' },
    { action: 'tree', ...base, path: '', offset: -1 },
    { action: 'say', ...base, text: 'ok', models: { r: { provider: 'bogus' } } },
    { action: 'say', ...base, text: 'ok', models: { r: { write: true } } },
    { action: 'task', ...base, title: 'ok', request: 'x'.repeat(16001) },
    { action: 'approveMerge', ...base, token: 'x', confirm: false },
    { action: 'state', extra: 'x'.repeat(90000) },
  ])
    assert.equal(parseRequest(bad), null);
});

test('폴더 경로의 경계를 지켜 하위 담당자를 찾고 다른 직원의 비슷한 이름은 구분한다', () => {
  const index = ownershipIndex(
    [
      { path: 'src/auth', ids: ['dev'] },
      { path: 'src/author', ids: ['writer'] },
    ],
    [
      { id: 'dev', name: '개발' },
      { id: 'writer', name: '작가' },
    ],
  );
  assert.equal(index('src').mixed, true);
  assert.deepEqual(index('src/auth/api.ts'), { owners: ['dev'], label: '개발', mixed: false });
  assert.equal(index('src/author/v1/guide.md').label, '작가');
  assert.deepEqual(index('src/authors').owners, []);
  assert.deepEqual(index('src/authors/api.ts').owners, []);
});
