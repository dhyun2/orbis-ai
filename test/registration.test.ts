import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, readdir, writeFile, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { readRoster } from '@studio/agents';
import { Studio } from '@studio/engine';
import { tree } from '@studio/workspace';

test('기존 폴더 등록과 직군 가져오기는 별개다. 설정을 끄면 명시적으로 다시 읽을 때만 가져온다', async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'studio-registration-')));
  const path = join(root, 'project'),
    agents = join(path, '.codex', 'agents');
  await mkdir(agents, { recursive: true });
  const file = join(agents, 'translator.toml');
  const config =
    'name="translator"\ndeveloper_instructions="번역을 검수한다."\nsandbox_mode="read-only"\n';
  await writeFile(file, config);
  await mkdir(join(path, 'src'));
  await mkdir(join(path, 'src', 'content'));
  const original = join(path, 'src', 'content', 'notes.md');
  await writeFile(original, '기존 글');
  const before = await readdir(path, { recursive: true });
  let reads = 0;
  const studio = new Studio(join(root, 'studio.sqlite'), {
    async readRoster(dir) {
      reads++;
      return readRoster(dir);
    },
  });
  t.after(async () => {
    await studio.shutdown();
    await rm(root, { recursive: true, force: true });
  });
  const projectId = await studio.action({ action: 'register', path, importRoles: false });
  assert.equal(reads, 0);
  const p = studio.project(projectId);
  assert(p.roles.some((role) => role.id === 'developer'));
  assert(!p.roles.some((role) => role.id === 'translator'));
  assert.equal(studio.snapshot().tasks.length, 0);
  assert.equal((await tree(p)).entries[0].label, '미배정');
  await studio.action({ action: 'bind', projectId, path: 'src/content', roleId: 'developer' });
  assert.equal((await tree(p)).entries[0].mixed, true);
  assert.equal((await tree(p, 'src/content')).entries[0].label, '개발');
  await studio.action({ action: 'bind', projectId, path: 'src/content', roleId: '' });
  await studio.action({ action: 'reload', projectId });
  assert.equal(reads, 1);
  assert.equal(p.roles.find((role) => role.id === 'translator')?.canWrite, false);
  assert.equal(
    p.roles.some((role) => role.id === 'developer'),
    false,
  );
  assert.deepEqual(await readdir(path, { recursive: true }), before);
  assert.equal(await readFile(file, 'utf8'), config);
  assert.equal(await readFile(original, 'utf8'), '기존 글');
});
