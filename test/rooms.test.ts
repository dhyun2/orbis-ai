import type { TestContext } from 'node:test';
import { dispatchFixture, type Fields, type Pending } from './fixture.ts';
import type { AgentResult } from '@studio/agents';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup } from 'node:sqlite';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { Studio, InputError } from '@studio/engine';
import { waitUntil } from './wait.ts';

async function fixture(t: TestContext, connected = true) {
  const base = await mkdtemp(join(tmpdir(), 'studio-rooms-'));
  const root = join(base, 'work');
  await mkdir(root);
  const calls: Pending[] = [];
  const sessions = new Set<Studio>();
  function open(db = join(base, 'test.sqlite')) {
    const s = new Studio(db, {
      codexStatus: async () => ({ connected: true, auth: 'ChatGPT', version: 'test' }),
      runCodex(opts) {
        const { promise, resolve, reject } = Promise.withResolvers<AgentResult>();
        calls.push({ ...opts, resolve, reject });
        opts.signal!.addEventListener('abort', () => reject(opts.signal!.reason), { once: true });
        return promise;
      },
    });
    sessions.add(s);
    return s;
  }
  async function close(s: Studio) {
    sessions.delete(s);
    await s.shutdown();
  }
  t.after(async () => {
    for (const s of sessions) await close(s);
    await rm(base, { recursive: true, force: true });
  });
  const studio = open();
  if (connected) await studio.refresh();
  const projectId = await studio.action({ action: 'register', path: root });
  const send = (fields: Fields) => dispatchFixture(studio, projectId, fields);
  const create = (roleIds: unknown, fields: Fields = {}) =>
    send({ action: 'room', title: '시작 회의', text: '이동 방식을 검토해 줘', roleIds, ...fields });
  const room = (id: string) => studio.snapshot().rooms.find((r) => r.id === id)!;
  async function reply(i: number, report: string, usage?: Record<string, number>) {
    calls[i].resolve({ report, usage });
    await flush();
  }
  return { studio, root, base, calls, open, close, send, create, room, reply, projectId };
}

test('회의는 요청한 순서대로 한 번씩만 대화하며 초대와 일부 지명, 재시작 후의 대화를 보존한다', async (t) => {
  const { studio, create, room, calls, reply, root, send, open, close, projectId } = await fixture(t);
  const id = await create(['planner', 'developer'], { write: true, mode: 'discussion' });
  assert.equal(studio.snapshot().tasks.length, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cwd, await realpath(root));
  assert.equal(calls[0].write, false);
  assert.match(calls[0].prompt, /읽기 전용/);
  assert.match(calls[0].prompt, /이동 방식을 검토해 줘/);
  assert.equal(room(id).status, 'running');
  assert.equal(room(id).activeRoleId, 'planner');
  assert.deepEqual(room(id).pendingRoleIds, ['developer']);
  calls[0].onEvent!({ kind: 'message', text: '조작 규칙 확인 중' });
  assert.equal(room(id).progress, '조작 규칙 확인 중');
  await assert.rejects(send({ action: 'say', id, text: '추가 질문' }), InputError);
  await send({ action: 'invite', id, roleIds: ['qa_reviewer'] });
  assert.deepEqual(room(id).roleIds, ['planner', 'developer', 'qa_reviewer']);
  assert.deepEqual(room(id).pendingRoleIds, ['developer']);
  const usage = { input_tokens: 20, output_tokens: 7 };
  await reply(0, '손을 떼는 순간을 살펴봅시다.', usage);
  assert.equal(calls.length, 2);
  assert.equal(room(id).activeRoleId, 'developer');
  assert.match(calls[1].prompt, /손을 떼는 순간/);
  assert.equal(calls[1].write, false);
  await reply(1, '이동 중 취소가 발생했습니다.');
  assert.equal(calls.length, 2);
  assert.equal(room(id).status, 'idle');
  assert.equal(room(id).activeRoleId, '');
  assert.deepEqual(room(id).pendingRoleIds, []);
  assert.deepEqual(
    room(id).messages.map((m) => m.roleId),
    ['director', 'planner', 'developer'],
  );
  assert.deepEqual(room(id).messages[1].usage, usage);
  assert.ok(room(id).messages.every((m) => m.id && m.name && m.text && m.time));
  await close(studio);
  const resumed = open();
  assert.equal(resumed.snapshot().rooms[0].id, id);
  await resumed.refresh();
  await resumed.action({
    action: 'say',
    projectId,
    id,
    text: '확인 방법은?',
    roleIds: ['qa_reviewer'],
  });
  assert.match(calls[2].prompt, /이동 중 취소/);
  assert.match(calls[2].prompt, /확인 방법은/);
  await reply(2, '첫 타격을 기록합니다.');
  assert.equal(calls.length, 3);
  assert.deepEqual(
    resumed.snapshot().rooms[0].messages.map((m) => m.roleId),
    ['director', 'planner', 'developer', 'director', 'qa_reviewer'],
  );
  await resumed.action({ action: 'say', projectId, id, text: '다 같이 한마디씩 해줘' });
  for (const index of [3, 4, 5]) await reply(index, '각자 의견 ' + index);
  assert.equal(calls.length, 6);
  assert.deepEqual(
    resumed
      .snapshot()
      .rooms[0].messages.slice(-3)
      .map((m) => m.roleId),
    ['planner', 'developer', 'qa_reviewer'],
  );
  assert.equal(resumed.snapshot().tasks.length, 0);
});

test('현재 프로젝트의 담당별 활동과 보고서를 발췌하고 다른 프로젝트와 회의는 섞지 않는다', async (t) => {
  const { base, send, create, calls, reply } = await fixture(t);
  const path = join(base, 'other');
  await mkdir(path);
  const other = await send({ action: 'register', path });
  const task = {
    action: 'task',
    roleId: 'developer',
    title: '검기 조사',
    request: '발사 전 취소 조건',
  };
  await send({ ...task, projectId: other });
  await reply(0, '별도 프로젝트의 기밀');
  await send(task);
  calls[1].onEvent!({ kind: 'command', text: '발사 지연 검사' });
  await reply(1, '준비 중 이동하면 취소됩니다.');
  await create(['planner'], { text: '다른 회의의 특이사항' });
  await reply(2, '다른 방만의 내용');
  await create(['developer'], { text: '담당 업무 상황은?' });
  const prompt = calls[3].prompt;
  for (const text of ['검기 조사', '발사 지연 검사', '준비 중 이동하면 취소됩니다.', 'review']) {
    assert.ok(prompt.includes(text), text);
  }
  assert.doesNotMatch(prompt, /별도 프로젝트의 기밀|다른 회의의 특이사항|다른 방만의 내용/);
});

test('연결, 인원과 이름, 텍스트, 프로젝트 및 참여자 범위를 검증한 후에만 질문을 저장한다', async (t) => {
  const { studio, base, send, create, reply, calls, room } = await fixture(t, false);
  await assert.rejects(create(['producer']), InputError);
  await studio.refresh();
  for (const ids of [
    [],
    undefined,
    null,
    'planner',
    [5],
    ['missing'],
    ['director'],
    ['planner', 'planner'],
  ]) {
    await assert.rejects(create(ids), InputError);
  }
  for (const data of [{ title: '  ' }, { text: '' }, { text: 3 }, { text: 'x'.repeat(8001) }]) {
    await assert.rejects(create(['producer'], data), InputError);
  }
  assert.equal(studio.snapshot().rooms.length, 0);
  assert.equal(calls.length, 0);
  const extras: string[] = [];
  for (const name of ['리드', '캐릭터', '배경']) {
    extras.push(await send({ action: 'role', name, description: '시연' }));
  }
  const ids = ['planner', 'producer', 'developer', 'qa_reviewer', ...extras];
  await assert.rejects(create(ids), InputError);
  const id = await create(['producer']);
  await reply(0, '시작합니다.');
  await assert.rejects(send({ action: 'say', id, text: '누구?', roleIds: ['developer'] }), InputError);
  await assert.rejects(send({ action: 'say', id, text: '누구?', roleIds: [] }), InputError);
  await send({ action: 'invite', id, roleIds: ids.slice(0, 6) });
  await assert.rejects(send({ action: 'invite', id, roleIds: [ids.at(-1)] }), InputError);
  const path = join(base, 'outside');
  await mkdir(path);
  const projectId = await send({ action: 'register', path });
  for (const action of ['say', 'stopRoom', 'invite']) {
    await assert.rejects(
      send({ action, projectId, id, text: '질문', roleIds: ['producer'] }),
      InputError,
    );
  }
  assert.equal(calls.length, 1);
  assert.equal(room(id).roleIds.length, 6);
  assert.equal(room(id).messages.length, 2);
});

test('회의와 업무가 동시 실행 3건을 공유하고 같은 담당은 대기하며 취소 시 추가 발언이 없다', async (t) => {
  const { studio, create, send, calls, room, reply } = await fixture(t);
  await send({ action: 'task', roleId: 'developer', title: '작업', request: '검토해 줘' });
  const blocked = await create(['developer']);
  assert.equal(room(blocked).status, 'queued');
  assert.deepEqual(room(blocked).pendingRoleIds, ['developer']);
  const live = await create(['planner', 'qa_reviewer']);
  await create(['producer']);
  const waiting = await create(['qa_reviewer']);
  assert.equal(calls.length, 3);
  assert.equal(room(waiting).status, 'queued');
  await send({ action: 'stopRoom', id: blocked });
  assert.equal(room(blocked).status, 'cancelled');
  await send({ action: 'stopRoom', id: live });
  await flush();
  assert.equal(calls[1].signal!.aborted, true);
  assert.equal(room(live).status, 'cancelled');
  assert.deepEqual(room(live).pendingRoleIds, []);
  assert.equal(room(waiting).status, 'running');
  assert.equal(calls.length, 4);
  await reply(0, '개발 검토 끝');
  await reply(2, '총괄 확인');
  await reply(3, 'QA 확인');
  assert.equal(calls.length, 4);
  assert.equal(studio.snapshot().tasks.length, 1);
  assert.equal(room(blocked).messages.length, 1);
  assert.equal(room(live).messages.length, 1);
});

test('상위 폴더 작업자의 편집과 하위 폴더 대화가 서로 기다린다', async (t) => {
  const { root, create, send, room, calls, reply, studio } = await fixture(t);
  const path = join(root, 'sub');
  await mkdir(path);
  const child = await send({ action: 'register', path });
  const writer = {
    action: 'task',
    title: '수정',
    request: '수정 검토',
    roleId: 'developer',
    write: true,
  };
  await send(writer);
  const id = await create(['planner'], { projectId: child });
  assert.equal(room(id).status, 'queued');
  await waitUntil(() => calls.length > 0, '상위 폴더 편집이 시작되지 않았습니다.');
  assert.equal(calls[0].write, true);
  assert.equal(room(id).status, 'queued');
  await reply(0, '완료');
  await waitUntil(() => calls.length > 1, '편집 후 대화가 시작되지 않았습니다.');
  assert.equal(room(id).status, 'running');
  const next = await send(writer);
  assert.equal(studio.snapshot().tasks.find((t) => t.id === next)!.status, 'queued');
  assert.equal(calls.length, 2);
  await reply(1, '계획');
  await waitUntil(() => calls.length > 2, '대화 후 편집이 시작되지 않았습니다.');
  assert.equal(calls[2].write, true);
});

test('중간 발언 실패 시 남은 실행을 중단하고 새 질문부터 재개한다', async (t) => {
  const { create, room, calls, send, reply } = await fixture(t);
  const id = await create(['producer', 'developer', 'planner']);
  await reply(0, '확인한 항목');
  calls[1].reject(new Error('모의 오류'));
  await flush();
  assert.equal(room(id).status, 'failed');
  assert.match(room(id).error ?? '', /모의 오류/);
  assert.equal(room(id).activeRoleId, '');
  assert.deepEqual(room(id).pendingRoleIds, []);
  assert.equal(room(id).messages.length, 2);
  assert.equal(calls.length, 2);
  await send({ action: 'say', id, roleIds: ['planner'], text: '기획 의견만 알려줘' });
  assert.match(calls[2].prompt, /확인한 항목/);
  await reply(2, '기획 검토');
  assert.equal(room(id).status, 'idle');
  assert.ok(!room(id).error);
  assert.equal(calls.length, 3);
});

test('개별 면담과 회의가 실행 또는 대기 중에 중단되면 기록만 복구한다', async (t) => {
  const { studio, base, open, close, create, reply, calls } = await fixture(t);
  const first = await create(['producer', 'developer', 'qa_reviewer']);
  await reply(0, '기존 발언');
  const second = await create(['developer']);
  const path = join(base, 'snapshot.sqlite');
  await backup(studio.db, path);
  await close(studio);
  const resumed = open(path);
  await resumed.refresh();
  const { rooms } = resumed.snapshot();
  assert.equal(rooms.length, 2);
  assert.ok(rooms[0].updated >= rooms[1].updated);
  assert.equal(rooms.find((r) => r.id === first)!.messages[1].text, '기존 발언');
  assert.equal(rooms.find((r) => r.id === second)!.messages.length, 1);
  for (const room of rooms) {
    assert.equal(room.status, 'failed');
    assert.ok(room.error);
    assert.equal(room.activeRoleId, '');
    assert.deepEqual(room.pendingRoleIds, []);
  }
  assert.equal(calls.length, 2);
});

test('하위 직군의 독립 발언은 자기 지침과 질문만 받아 서로 다른 빈 폴더에서 실행한다', async (t) => {
  const { send, calls, create, reply, room, root } = await fixture(t);
  const a = await send({
    action: 'role',
    parentId: 'planner',
    name: '플레이 분석',
    description: '학습',
    instructions: 'PRIVATE-ALPHA',
  });
  const b = await send({
    action: 'role',
    parentId: 'planner',
    name: '경제 분석',
    description: '비용',
    instructions: 'PRIVATE-BETA',
  });
  await assert.rejects(
    send({ action: 'role', parentId: a, name: '하위 직원', description: '진단' }),
    InputError,
  );
  await assert.rejects(
    send({
      action: 'role',
      parentId: 'planner',
      name: '권한 확대',
      canWrite: true,
      description: '개발',
    }),
    InputError,
  );
  const direct = await create([a], { text: 'PRIVATE-DM' });
  await reply(0, 'PRIVATE-1');
  assert.equal(room(direct).status, 'idle');
  const id = await create([a, b], { text: 'PUBLIC-QUESTION' });
  assert.equal(room(id).mode, 'independent');
  assert.notEqual(calls[1].cwd, root);
  assert.match(calls[1].prompt, /PRIVATE-ALPHA/);
  assert.doesNotMatch(calls[1].prompt, /PRIVATE-1|PRIVATE-DM|PRIVATE-BETA/);
  await reply(1, 'ALPHA-OPINION');
  assert.notEqual(calls[1].cwd, calls[2].cwd);
  assert.match(calls[2].prompt, /PRIVATE-BETA/);
  assert.doesNotMatch(calls[2].prompt, /ALPHA-OPINION|PRIVATE-ALPHA|PRIVATE-1|PRIVATE-DM/);
  await reply(2, 'BETA-OPINION');
  await send({ action: 'say', id, mode: 'discussion', text: '공개 의견을 검토해 줘', roleIds: [a] });
  assert.match(calls[3].prompt, /BETA-OPINION/);
  assert.doesNotMatch(calls[3].prompt, /PRIVATE-BETA|PRIVATE-DM/);
  await reply(3, '검토');
  await send({ action: 'say', id, mode: 'independent', text: '다른 논제', roleIds: [a] });
  assert.doesNotMatch(calls[4].prompt, /BETA-OPINION|ALPHA-OPINION|PUBLIC-QUESTION|PRIVATE-BETA/);
  await reply(4, '응답');
});
