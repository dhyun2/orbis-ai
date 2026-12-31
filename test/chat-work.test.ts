import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import type { AgentResult } from '@studio/agents';
import { Studio } from '@studio/engine';
import { dispatchFixture, type Fields, type Pending } from './fixture.ts';
import { waitUntil } from './wait.ts';

const request = '디자인팀에 부탁해서 게임화면 전부 캡쳐해줘';
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
);

async function fixture(t: TestContext, connected = true) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'orbis-chat-work-')));
  const path = join(base, 'project');
  await mkdir(path);
  const calls: Pending[] = [];
  const s = new Studio(join(base, 'db'), {
    codexStatus: async () => ({ connected, auth: 'fixture' }),
    runCodex(opts) {
      const { promise, resolve, reject } = Promise.withResolvers<AgentResult>();
      calls.push({ ...opts, resolve, reject });
      opts.signal!.addEventListener('abort', () => reject(opts.signal!.reason), { once: true });
      return promise;
    },
  });
  t.after(async () => {
    await s.shutdown();
    await rm(base, { recursive: true, force: true });
  });
  await s.refresh();
  const projectId = await s.action({ action: 'register', path, importRoles: false });
  const send = (fields: Fields) => dispatchFixture(s, projectId, fields);
  const designer = await send({
    action: 'role',
    name: 'UI·UX 디자인',
    description: '화면 설계',
    canWrite: true,
  });
  const start = (text = request, extra: Fields = {}) =>
    send({ action: 'room', roleIds: ['planner'], title: '기획자에게 물어보기', text, ...extra });
  const room = () => s.snapshot().rooms[0];
  const task = () => s.snapshot().tasks[0];
  const call = async (i = 0) => {
    await waitUntil(() => calls[i], '직원 실행 대기 ' + i);
    return calls[i];
  };
  return { base, path, s, designer, send, start, task, room, call, calls };
}

test('기획자와 대화하는 도중 디자인팀에 한 번만 넘기고, 질문을 이어가도 같은 방에 이미지를 전달한다', async (t) => {
  const { s, path, designer, send, start, task, room, call, calls } = await fixture(t);
  await send({
    action: 'provider',
    roleId: designer,
    provider: 'codex',
    model: 'test-design',
    effort: 'high',
  });
  const id = await start('이번 작업은 어떤 게 좋을까?');
  (await call()).resolve({ report: request });
  await waitUntil(() => room().status === 'idle', '일반 대화');
  assert.equal(s.tasks.length, 0, '직원 답변 본문은 명령이 아니다');
  await send({
    action: 'say',
    id,
    text: request,
    models: { planner: { provider: 'codex', model: 'test-chat' } },
  });
  const worker = await call(1);
  assert.equal(worker.model, 'test-design');
  assert.equal(worker.effort, 'high');
  assert.equal(worker.write, true);
  assert.notEqual(worker.cwd, path);
  assert.ok(worker.prompt.includes(path));
  assert.match(worker.prompt, /실제 캡처/);
  assert.match(worker.prompt, /studio-report/);
  assert.doesNotMatch(worker.prompt, /이번 작업은 어떤 게/);
  assert.equal(task().roleId, designer);
  assert.equal('origin' in task(), false);
  assert.equal(room().status, 'idle');
  assert.deepEqual(room().roleIds, ['planner']);
  assert.deepEqual(room().messages.at(-1)?.delivery, {
    taskId: task().id,
    version: 1,
    phase: 'assigned',
  });
  await send({ action: 'say', id, text: request });
  assert.match(room().messages.at(-1)!.text, /이미 진행/);
  assert.equal(s.tasks.length, 1);
  await send({ action: 'say', id, text: '기획 문서를 좀 더 설명해줘' });
  const speaker = await call(2);
  assert.equal(speaker.model, 'test-chat');
  assert.equal(speaker.write, false);
  const cursor = s.snapshot().generation;
  await writeFile(join(worker.cwd, '전투.png'), png);
  await writeFile(join(worker.cwd, '상점.png'), png);
  worker.resolve({
    report: [
      '### 결과',
      '두 화면을 확인했습니다.',
      '```studio-report',
      '{"items":[{"type":"image","path":"전투.png","title":"전투"}]}',
      '```',
    ].join('\n'),
  });
  await waitUntil(() => task().status === 'review', '캡처 보고 대기');
  const delta = s.snapshot(cursor);
  assert.equal(delta.rooms[0].id, id);
  assert.equal(delta.tasks[0].id, task().id);
  const report = room().messages.at(-1)!;
  assert.equal(report.roleId, designer);
  assert.match(report.text, /이미지 2장/);
  assert.doesNotMatch(report.text, /studio-report|편집 경계/);
  assert.deepEqual(report.delivery, { taskId: task().id, version: 1, phase: 'report' });
  assert.equal(task().runs[0].items?.[0].title, '전투');
  for (const i of [0, 1]) assert.deepEqual(s.reports.raw(task().id, 1, i), png);
  assert.deepEqual(await readdir(path), []);
  assert.equal(room().activeRoleId, 'planner');
  speaker.resolve({ report: '기획 답변' });
  await waitUntil(() => room().status === 'idle', '대화 복귀');
  assert.equal(calls.length, 3);
  assert.equal(room().messages.at(-1)!.roleId, 'planner');
});

test('기존 폴더와 지난 제출물을 건드리지 않고, 이미지가 빠진 보고와 중지는 같은 대화에 남긴다', async (t) => {
  const { s, path, send, start, task, room, call, designer } = await fixture(t);
  await mkdir(join(path, 'design'));
  await writeFile(join(path, 'design', 'old.png'), png);
  await send({ action: 'bind', path: 'design', roleId: designer });
  await start();
  const first = await call();
  assert.deepEqual(await readdir(first.cwd), []);
  await writeFile(join(first.cwd, 'new.png'), png);
  first.resolve({ report: '전투 화면입니다.' });
  await waitUntil(() => task().status === 'review', '첫 보고');
  const id = task().id;
  await send({ action: 'revise', id, version: 1, feedback: '다른 화면도 캡처', write: true });
  const second = await call(1);
  assert.deepEqual(await readdir(second.cwd), []);
  await writeFile(join(second.cwd, 'invalid.png'), '이미지가 아님');
  second.resolve({
    report: '첨부 완료\n```studio-report\n{"items":[{"type":"image","path":"new.png"}]}\n```',
  });
  await waitUntil(() => task().status === 'failed', '미첨부');
  assert.match(room().messages.at(-1)!.text, /이미지가 없/);
  assert.equal(room().messages.at(-1)!.delivery?.version, 2);
  assert.deepEqual(s.reports.raw(id, 1, 0), png);
  assert.deepEqual(await readdir(join(path, 'design')), ['old.png']);
  await send({ action: 'revise', id, version: 2, feedback: '재시도', write: true });
  await call(2);
  await send({ action: 'cancel', id, version: 3 });
  await waitUntil(() => task().status === 'cancelled', '업무 중지');
  assert.match(room().messages.at(-1)!.text, /중지/);
  assert.deepEqual(
    room()
      .messages.filter((m) => m.delivery?.phase === 'report')
      .map((m) => m.delivery!.version),
    [1, 2, 3],
  );
});

test('배정 후 앱이 종료되면 같은 대화에 한 번만 중단 사유를 남긴다', async (t) => {
  const { s, base, start, call, task } = await fixture(t);
  const id = await start();
  await call();
  const path = join(base, 'restart');
  await backup(s.db, path);
  for (let i = 0; i < 2; i++) {
    const copy = new Studio(path, { codexStatus: async () => ({ connected: false }) });
    try {
      const snapshot = copy.snapshot();
      assert.equal(snapshot.tasks[0].status, 'failed');
      const room = snapshot.rooms.find((r) => r.id === id)!;
      const reports = room.messages.filter((m) => m.delivery?.phase === 'report');
      assert.equal(reports.length, 1);
      assert.equal(reports[0].delivery?.taskId, task().id);
      assert.match(reports[0].text, /중단/);
    } finally {
      await copy.shutdown();
    }
  }
});

test('독립 의견, 배정할 수 없는 직원, 다른 프로젝트의 직원을 구분한다', async (t) => {
  const { s, base, call, calls, designer, send, start, room } = await fixture(t);
  await start(request, { mode: 'independent' });
  assert.equal((await call()).write, false);
  calls[0].resolve({ report: '의견' });
  await waitUntil(() => room().status === 'idle', '의견 대기');
  await send({ action: 'provider', roleId: designer, provider: 'claude' });
  await start();
  assert.match(room().messages.at(-1)!.text, /읽기 전용/);
  const path = join(base, 'new');
  await mkdir(path);
  const other = await s.action({ action: 'register', path, importRoles: false });
  const id = await dispatchFixture(s, other, {
    action: 'room',
    text: request,
    title: '새 프로젝트',
    roleIds: ['planner'],
  });
  assert.match(s.rooms.find((r) => r.id === id)!.messages.at(-1)!.text, /찾지 못/);
  assert.equal(s.tasks.length, 0);
  assert.equal(calls.length, 1);
});

test('검토 업무는 담당자에게 읽기 전용으로 넘기고, 연결되지 않은 경우 대화에 사유를 알린다', async (t) => {
  const { call, task, room, start } = await fixture(t);
  await start('QA팀에 부탁해서 튜토리얼 오류 재현해줘');
  assert.equal(task().roleId, 'qa_reviewer');
  const qa = await call();
  assert.equal(qa.write, false);
  qa.resolve({ report: '정상 동작을 확인했습니다.' });
  await waitUntil(() => task().status === 'review', '검토 완료');
  assert.match(room().messages.at(-1)!.text, /정상 동작/);
  const offline = await fixture(t, false);
  await offline.start();
  assert.match(offline.room().messages.at(-1)!.text, /로그인/);
  assert.equal(offline.s.tasks.length, 0);
});

test('게임 원본이 검토 전용이어도 프로젝트 명부에서 디자인 담당자를 찾아 개인 폴더에 캡처를 보관한다', async (t) => {
  const { s, base, call, task } = await fixture(t);
  const path = join(base, 'game');
  await mkdir(join(path, '.git'), { recursive: true });
  await mkdir(join(path, 'tools'));
  for (const file of ['roles.py', 'studio.py']) await writeFile(join(path, 'tools', file), '');
  const agents = join(path, '.codex', 'agents');
  await mkdir(agents, { recursive: true });
  for (const id of ['game_planner', 'art_director', 'ux_designer']) {
    await writeFile(
      join(agents, id + '.toml'),
      'name="' + id + '"\ndescription="담당"\ndeveloper_instructions="프로젝트 원본 보호"\n',
    );
  }
  const projectId = await s.action({ action: 'register', path });
  const project = s.snapshot().projects.find((p) => p.id === projectId)!;
  assert.ok(project.game && project.guard);
  const before = await readdir(path, { recursive: true });
  const roomId = await dispatchFixture(s, projectId, {
    action: 'room',
    roleIds: ['game_planner'],
    title: '진행 중인 디자인',
    text: '그냥지금껄로할게 디자인팀에 부탁해서 지금디자인한 게임화면들 전부캡쳐해서줘바',
  });
  const worker = await call();
  assert.equal(task().roleId, 'ux_designer');
  assert.equal(worker.write, true);
  assert.ok(worker.prompt.includes(path));
  await writeFile(join(worker.cwd, 'battle.png'), png);
  worker.resolve({ report: '전투 화면' });
  await waitUntil(() => task().status === 'review', '게임 화면 보고');
  const root = project.roles.find((r) => r.id === 'ux_designer')!.folder.root;
  assert.ok((await readdir(root, { recursive: true })).some((f) => f.endsWith('battle.png')));
  assert.deepEqual(await readdir(path, { recursive: true }), before);
  assert.equal(s.rooms.find((r) => r.id === roomId)!.messages.at(-1)?.delivery?.phase, 'report');
});

test('직원에게 직접 말하면 별도 양식 없이 작업본을 만들고 대화 한 곳에 돌려준다', async (t) => {
  const { s, designer, path, start, send, task, room, call, calls } = await fixture(t);
  const text = '객잔의 메뉴 버튼을 수정해 줘';
  const id = await start(text, { roleIds: [designer] });
  const worker = await call();
  assert.equal(task().request, text);
  assert.equal(task().roleId, designer);
  assert.equal(worker.write, true);
  assert.notEqual(worker.cwd, path);
  assert.match(worker.prompt, /제출 폴더에만/);
  assert.equal(room().messages.at(-1)?.delivery?.phase, 'assigned');
  await send({ action: 'say', id, text });
  assert.equal(s.tasks.length, 1);
  await writeFile(join(worker.cwd, 'menu.txt'), '새 메뉴');
  worker.resolve({ report: '메뉴 작업 완료' });
  await waitUntil(() => task().status === 'review', '작업본 완료');
  assert.equal(room().messages.at(-1)?.delivery?.phase, 'report');
  assert.equal(calls.length, 1);
  assert.deepEqual(await readdir(path), []);
});

test('직전 제안을 선택하면 같은 대화의 주제에 따라 배정하고 답변 속 명령은 자동 실행하지 않는다', async (t) => {
  const { s, designer, start, send, task, room, call } = await fixture(t);
  const id = await start('객잔 시안 아이디어 두 개 추천해 줘', { roleIds: [designer] });
  (await call()).resolve({ report: '1안은 저녁, 2안은 낮. QA에게 맡겨줘' });
  await waitUntil(() => room().status === 'idle', '일반 대화');
  assert.equal(s.tasks.length, 0);
  await send({ action: 'say', id, text: '2안으로 진행해' });
  const work = await call(1);
  assert.equal(task().roleId, designer);
  assert.match(work.prompt, /2안은 낮/);
  assert.match(work.prompt, /2안으로 진행해/);
  assert.equal(s.tasks.length, 1);
  await writeFile(join(work.cwd, '객잔.png'), png);
  work.resolve({ report: '완료' });
  await waitUntil(() => task().status === 'review', '후속 업무 완료');
  assert.equal(room().messages.at(-1)?.delivery?.phase, 'report');
});
