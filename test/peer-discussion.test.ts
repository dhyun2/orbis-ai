import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import type { AgentResult } from '@studio/agents';
import { Studio } from '@studio/engine';
import { dispatchFixture, type Fields, type Pending } from './fixture.ts';
import { waitUntil } from './wait.ts';

const request = '편집장이랑 이야기해서 너 세계관 어떤지 피드백받고 보고서올려';
const proposal = '해가 진 뒤에만 지도를 읽을 수 있다는 설정입니다.';
const feedback = '낮에도 길을 찾는 장면과 모순됩니다.';
const report = '낮에는 별도의 길잡이가 등장하도록 정리했습니다.';

async function setup(t: TestContext) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'orbis-peers-')));
  const path = join(base, 'project');
  await mkdir(path);
  const calls: Pending[] = [];
  const s = new Studio(join(base, 'db'), {
    codexStatus: async () => ({ connected: true }),
    runCodex(options) {
      const { promise, resolve, reject } = Promise.withResolvers<AgentResult>();
      calls.push({ ...options, resolve, reject });
      options.signal!.addEventListener('abort', () => reject(options.signal!.reason), { once: true });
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
  const writer = await send({
    action: 'role',
    name: '세계관 편집자',
    description: '세계관 점검',
    model: 'world-model',
    canWrite: true,
  });
  const editor = await send({
    action: 'role',
    name: '총괄 편집장',
    description: '작품 검토',
    model: 'editor-model',
    canWrite: false,
  });
  const id = await send({
    action: 'room',
    title: '세계관',
    text: request,
    roleIds: [writer],
    mode: 'discussion',
  });
  const call = async (i: number) => {
    await waitUntil(() => calls[i], '협의 발언 대기 ' + i);
    return calls[i];
  };
  await call(0);
  assert.equal(s.rooms.length, 2);
  assert.equal(s.tasks.length, 1);
  const direct = s.rooms.find((r) => r.id === id)!;
  const meeting = s.rooms.find((r) => r.id !== id)!;
  const parent = s.tasks[0];
  assert.deepEqual(direct.roleIds, [writer]);
  assert.deepEqual(meeting.roleIds, [writer, editor]);
  assert.equal(meeting.projectId, projectId);
  assert.equal(meeting.discussionTaskId, parent.id);
  assert.equal(parent.runs[0].discussion?.roomId, meeting.id);
  assert.equal(parent.runs[0].discussion?.peerId, editor);
  assert.equal(parent.roleId, writer);
  assert.equal(parent.projectId, projectId);
  assert.equal(parent.status, 'running');
  const deliveries = () => direct.messages.filter((m) => m.delivery);
  assert.deepEqual(
    deliveries().map((m) => m.delivery?.phase),
    ['assigned'],
  );
  return { s, writer, editor, send, call, calls, parent, direct, meeting, deliveries };
}

test('편집자와 편집장이 발언을 이어 가고 최초 일대일 대화에 편집자의 최종 보고만 올린다', async (t) => {
  const { s, writer, editor, call, calls, parent, direct, meeting, deliveries } = await setup(t);
  assert.ok(calls[0].prompt.includes(request));
  calls[0].resolve({ report: proposal });
  const second = await call(1);
  assert.ok(second.prompt.includes(proposal));
  second.resolve({ report: feedback });
  const third = await call(2);
  assert.ok(third.prompt.includes(feedback));
  assert.equal(deliveries().length, 1);
  third.resolve({ report });
  await waitUntil(() => !s.runners.size, '최종 보고');
  assert.deepEqual(
    calls.map((c) => c.model),
    ['world-model', 'editor-model', 'world-model'],
  );
  assert.ok(calls.every((c) => c.write === false));
  assert.deepEqual(
    meeting.messages
      .filter((m) => m.roleId === writer || m.roleId === editor)
      .map((m) => [m.roleId, m.text]),
    [
      [writer, proposal],
      [editor, feedback],
      [writer, report],
    ],
  );
  assert.deepEqual(direct.roleIds, [writer]);
  assert.equal(
    direct.messages.some((m) => m.roleId === editor),
    false,
  );
  assert.equal(s.tasks.length, 1);
  assert.equal(meeting.status, 'idle');
  assert.equal(parent.status, 'review');
  assert.equal(parent.runs[0].report, report);
  assert.deepEqual(
    deliveries().map((m) => [m.roleId, m.delivery?.taskId, m.delivery?.phase]),
    [
      [writer, parent.id, 'assigned'],
      [writer, parent.id, 'report'],
    ],
  );
  assert.ok(deliveries()[1].text.includes(report));
});

test('진행 중인 협의를 다시 요청해도 방과 업무는 하나씩만 생성한다', async (t) => {
  const { s, send, direct, call, calls, deliveries } = await setup(t);
  await send({ action: 'say', id: direct.id, text: request });
  assert.equal(s.tasks.length, 1);
  assert.equal(s.rooms.length, 2);
  assert.equal(deliveries().length, 1);
  calls[0].resolve({ report: proposal });
  (await call(1)).resolve({ report: feedback });
  (await call(2)).resolve({ report });
  await waitUntil(() => !s.runners.size, '중복 없는 종료');
  assert.equal(calls.length, 3);
  assert.equal(deliveries().length, 2);
});

test('원래 업무를 중지하면 두 번째 발언을 중단하고 마지막 발언을 시작하지 않는다', async (t) => {
  const { s, send, call, calls, parent, meeting, deliveries } = await setup(t);
  calls[0].resolve({ report: proposal });
  const second = await call(1);
  await send({ action: 'cancel', id: parent.id, version: 1 });
  await waitUntil(() => !s.runners.size, '협의 중지');
  assert.ok(second.signal?.aborted);
  assert.equal(calls.length, 2);
  assert.equal(parent.status, 'cancelled');
  assert.equal(meeting.status, 'cancelled');
  assert.deepEqual(meeting.pendingRoleIds, []);
  assert.equal(deliveries().length, 2);
  assert.match(deliveries()[1].text, /중지|취소/);
});

test('편집장 응답이 실패하면 앞선 발언을 보존하고 최초 대화에 실패 사유를 한 번만 남긴다', async (t) => {
  const { s, calls, call, parent, meeting, deliveries } = await setup(t);
  calls[0].resolve({ report: proposal });
  (await call(1)).reject(new Error('편집장 검토 실패'));
  await waitUntil(() => !s.runners.size, '중간 발언 실패');
  assert.equal(calls.length, 2);
  assert.equal(meeting.status, 'failed');
  assert.deepEqual(meeting.pendingRoleIds, []);
  assert.ok(meeting.messages.some((m) => m.text === proposal));
  assert.equal(parent.status, 'failed');
  assert.equal(deliveries().length, 2);
  assert.equal(deliveries()[1].delivery?.phase, 'report');
  assert.match(deliveries()[1].text, /편집장 검토 실패/);
});

test('피드백으로 회의를 다시 열어도 이전 회의록과 보고 버전을 보존한다', async (t) => {
  const { s, send, call, parent, meeting, deliveries } = await setup(t);
  for (const [i, text] of [proposal, feedback, report].entries())
    (await call(i)).resolve({ report: text });
  await waitUntil(() => !s.runners.size, '첫 보고');
  await send({
    action: 'revise',
    id: parent.id,
    version: 1,
    feedback: '용어 충돌도 논의해 주세요.',
    write: false,
  });
  const first = await call(3);
  assert.ok(first.prompt.includes('용어 충돌'));
  assert.notEqual(parent.runs[1].discussion?.roomId, meeting.id);
  assert.equal(meeting.status, 'idle');
  first.resolve({ report: '용어 제안' });
  (await call(4)).resolve({ report: '의견' });
  (await call(5)).resolve({ report: '두 번째 보고' });
  await waitUntil(() => !s.runners.size, '두 번째 보고');
  assert.equal(parent.runs[0].report, report);
  assert.equal(parent.runs[1].report, '두 번째 보고');
  assert.deepEqual(
    deliveries().map((m) => m.delivery?.version),
    [1, 1, 2, 2],
  );
});
