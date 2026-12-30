import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { writerRooms } from '@studio/contracts';
import type { AgentRequest } from '@studio/agents';
import { InputError, Studio, type EngineDeps } from '@studio/engine';
import { tree } from '@studio/workspace';

const link = process.platform === 'win32' ? 'junction' : 'dir';

async function env(t: TestContext) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'studio-writers-')));
  const game = join(base, 'game');
  await mkdir(join(game, '.git'), { recursive: true });
  await mkdir(join(game, 'tools'));
  for (const name of ['studio.py', 'roles.py']) await writeFile(join(game, 'tools', name), '');
  await writeFile(join(game, '이야기.md'), '게임 자료');
  const sessions = new Set<Studio>();
  const open = (options: EngineDeps = {}) => {
    const studio = new Studio(join(base, 'studio.sqlite'), {
      codexStatus: async () => ({ connected: true }),
      runCodex: async () => {
        throw Error('호출하지 말아야 하는 모델');
      },
      ...options,
    });
    sessions.add(studio);
    return studio;
  };
  const close = async (s: Studio) => {
    sessions.delete(s);
    await s.shutdown();
  };
  t.after(async () => {
    for (const s of sessions) await close(s);
    await rm(base, { recursive: true, force: true });
  });
  return { base, game, open, close };
}

test('작가실은 원본 옆에 한 번만 생기고 재시작과 명단 새로고침 후에도 독립된 직원·좌석·폴더를 유지한다', async (t) => {
  const { game, base, open, close } = await env(t);
  const s = open();
  const source = await s.action({ action: 'register', path: game });
  const gameBefore = structuredClone(s.snapshot().projects[0]);
  const gen = s.generation;
  // An extra path supplied by the client must not override the generated location.
  const duplicate = { action: 'writersRoom', projectId: source, path: game } as const;
  const [id, again] = await Promise.all([
    s.createWritersRoom(source),
    s.action(duplicate),
    assert.rejects(s.register({ path: join(base, 'novel') }), /작가실을 만드는 중/),
  ]);
  assert.equal(id, again);
  assert.equal(await s.createWritersRoom(id), id);
  const result = s.snapshot(gen);
  assert.equal(result.projects.length, 1);
  assert.deepEqual(s.snapshot().projects[0], gameBefore);
  const [w] = result.projects;
  assert.equal(w.writerSourceId, source);
  assert.equal(w.name, '작가실');
  assert.equal(w.path, join(base, 'novel'));
  assert.equal(w.game, false);
  assert.equal(w.git, false);
  assert.equal(w.guard, '');
  assert.deepEqual(w.areas, [
    { path: '원고', ids: ['novelist'] },
    { path: '설정', ids: ['lore_editor'] },
  ]);
  assert.deepEqual(
    w.roles.map((r) => r.name),
    ['총괄 편집장', '소설 작가', '세계관 편집자', '교정 담당', '첫 독자'],
  );
  assert.deepEqual(
    w.roles.filter((r) => r.canWrite).map((r) => r.id),
    ['novelist', 'lore_editor'],
  );
  assert.equal(w.floors[0].name, '작가실');
  assert.deepEqual(w.floors[0].rooms, writerRooms());
  assert.equal(w.floors[0].seats[6], 'lore_editor');
  assert.deepEqual(await readdir(join(w.path, '원고')), []);
  const files = await tree(s.project(id));
  assert.deepEqual(files.entries.find((e) => e.name === '원고')?.owners, ['novelist']);
  assert.ok(!files.entries.some((e) => e.name === '이야기.md'));
  await assert.rejects(s.action({ action: 'register', path: join(w.path, '원고') }), InputError);
  await assert.rejects(s.action({ action: 'register', path: base }), InputError);
  await close(s);
  const reopened = open();
  assert.equal(await reopened.createWritersRoom(source), id);
  await reopened.action({ action: 'reload', projectId: id });
  assert.deepEqual(
    reopened.snapshot().projects.find((p) => p.id === id),
    w,
  );
});

test('상위 저장소와 기존 파일·링크를 피하고 작가실 또는 원본의 경로 바꿔치기를 거절한다', async (t) => {
  const { game, base, open } = await env(t);
  await symlink(game, join(base, 'novel'), link);
  await writeFile(join(base, 'novel-2'), '기존 파일');
  const s = open();
  const sub = await s.register({ path: join(game, 'tools') });
  const id = await s.createWritersRoom(sub);
  const novel = s.project(id).path;
  assert.equal(novel, join(base, 'novel-3'));
  assert.equal(await readFile(join(base, 'novel-2'), 'utf8'), '기존 파일');
  assert.deepEqual((await readdir(join(game, 'tools'))).sort(), ['roles.py', 'studio.py']);
  await rm(novel, { recursive: true });
  await symlink(game, novel, link);
  await assert.rejects(s.createWritersRoom(sub), InputError);
  await assert.rejects(s.action({ action: 'reload', projectId: id }), InputError);
  assert.equal(s.snapshot().projects.length, 2);
});

test('생성 중 명단을 읽지 못하면 새 폴더만 정리하고 같은 경로에 다시 시작한다', async (t) => {
  const { game, base, open } = await env(t);
  const s = open();
  const source = await s.register({ path: game });
  const roster = s.deps.readRoster;
  s.deps.readRoster = async () => [];
  await assert.rejects(s.createWritersRoom(source), InputError);
  assert.equal(s.snapshot().projects.length, 1);
  assert.ok(!(await readdir(base)).includes('novel'));
  s.deps.readRoster = roster;
  const id = await s.createWritersRoom(source);
  assert.equal(s.project(id).path, join(base, 'novel'));
});

test('작가실의 편집은 담당 폴더의 사본에서만 실행하고 게임 대화와 작업을 공유하지 않는다', async (t) => {
  const { game, open } = await env(t);
  const calls: AgentRequest[] = [];
  const s = open({
    runCodex: async (opts) => {
      calls.push(opts);
      if (opts.write) {
        assert.deepEqual(await readdir(opts.cwd), []);
        await writeFile(join(opts.cwd, '1화.md'), '소설 초고');
      }
      return { report: '확인 완료' };
    },
  });
  await s.refresh();
  const source = await s.register({ path: game });
  const id = await s.createWritersRoom(source);
  const p = s.project(id);
  const drain = async () => {
    while (s.runners.size) await Promise.all([...s.runners.values()].map((r) => r.done));
  };
  await s.action({
    action: 'task',
    projectId: source,
    title: '게임제목',
    request: '비공개게임메모',
    roleId: 'producer',
  });
  await drain();
  await s.action({
    action: 'room',
    projectId: id,
    title: '편집 회의',
    text: '어떤 원고부터 볼까?',
    roleIds: ['producer'],
  });
  await drain();
  assert.equal(calls[1].cwd, p.path);
  assert.doesNotMatch(calls[1].prompt, /게임제목|비공개게임메모/);
  const edit = (roleId: string, scope: string) =>
    s.action({
      action: 'task',
      projectId: id,
      title: '첫 화',
      request: '첫 장면을 작성해 줘',
      roleId,
      write: true,
      scope,
    });
  for (const [roleId, scope] of [
    ['copy_editor', '원고'],
    ['first_reader', '원고'],
    ['novelist', '설정'],
    ['novelist', ''],
    ['novelist', '../game'],
  ])
    await assert.rejects(edit(roleId, scope), InputError);
  assert.equal(calls.length, 2);
  const task = await edit('novelist', '원고');
  await drain();
  assert.equal(s.snapshot().tasks.find((x) => x.id === task)?.status, 'review');
  assert.notEqual(calls[2].cwd, p.path);
  assert.ok(!calls[2].prompt.includes(game) && !calls[2].prompt.includes(p.path));
  assert.equal(await readFile(join(p.path, '원고', '1화.md'), 'utf8'), '소설 초고');
  assert.deepEqual(await readdir(join(p.path, '설정')), []);
  assert.equal(await readFile(join(game, '이야기.md'), 'utf8'), '게임 자료');
  assert.ok(!(await readdir(game)).includes('1화.md'));
});
