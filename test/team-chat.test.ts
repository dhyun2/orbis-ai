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

const request = '전체 화면을 분석해서 개선점 정리해줘';
const rooms = ['객잔', '기연', '강호첩', '장비'];

async function setup(t: TestContext, count = 2) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'orbis-team-chat-')));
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
  const lead = await send({
    action: 'role',
    name: '디자인팀',
    description: '디자인 조율',
    canWrite: true,
    model: 'lead-model',
  });
  const ids: string[] = [];
  for (const area of rooms.slice(0, count)) {
    ids.push(
      await send({
        action: 'role',
        parentId: lead,
        name: area + ' 디자인팀',
        description: area + ' 담당',
        canWrite: true,
      }),
    );
  }
  const call = async (i: number) => {
    await waitUntil(() => calls[i], '실행 대기 ' + i);
    return calls[i];
  };
  const start = (text = request) =>
    send({ action: 'room', roleIds: [lead], title: '디자인', text, mode: 'discussion' });
  const jobs = ids.map((id, i) => ({
    id,
    title: rooms[i] + ' 화면',
    request: rooms[i] + '의 개선점을 정리한다',
    output: 'report',
  }));
  const dispatch = async () => {
    (await call(0)).resolve({ report: JSON.stringify({ jobs }) });
    await call(count);
    return calls.slice(1, count + 1);
  };
  const deliveries = () => s.rooms[0].messages.filter((m) => m.delivery);
  return { s, path, base, lead, ids, send, calls, call, start, dispatch, deliveries, jobs };
}

test('팀장이 네 명에게 동시에 배정하고 마지막 제출까지 기다려 한 번만 종합 보고한다', async (t) => {
  const { s, lead, ids, send, start, dispatch, calls, call, deliveries } = await setup(t, 4);
  const id = await start();
  const planner = await call(0);
  assert.equal(planner.model, 'lead-model');
  assert.equal(planner.write, false);
  for (const member of ids) assert.ok(planner.prompt.includes(member));
  const parent = s.tasks[0];
  assert.equal(parent.roleId, lead);
  assert.equal(parent.runs[0].team?.stage, 'planning');
  const workers = await dispatch();
  const children = s.tasks.filter((x) => x.leadTaskId === parent.id);
  assert.deepEqual(new Set(children.map((c) => c.roleId)), new Set(ids));
  assert.deepEqual(new Set(parent.runs[0].team?.taskIds), new Set(children.map((c) => c.id)));
  assert.equal(parent.runs[0].team?.stage, 'working');
  assert.ok(children.every((c) => c.status === 'running'));
  assert.ok(workers.every((w) => w.write === false));
  await send({ action: 'say', id, text: request });
  assert.equal(s.tasks.length, 5);
  assert.equal(deliveries().length, 1);
  for (const [i, worker] of workers.slice(1).entries())
    worker.resolve({ report: '검토 근거 ' + (i + 1) });
  await waitUntil(() => children.filter((c) => c.status === 'submitted').length === 3, '세 명 제출');
  assert.equal(calls.length, 5);
  workers[0].resolve({ report: '검토 근거 0' });
  const summary = await call(5);
  assert.equal(parent.runs[0].team?.stage, 'summary');
  assert.equal(summary.model, 'lead-model');
  assert.equal(summary.write, false);
  for (let i = 0; i < 4; i++) assert.ok(summary.prompt.includes('검토 근거 ' + i));
  summary.resolve({ report: '먼저 버튼 위치를 통일합니다.' });
  await waitUntil(() => !s.runners.size && parent.status === 'review', '종합 보고');
  assert.equal(calls.length, 6);
  assert.equal(s.rooms.length, 1);
  assert.deepEqual(s.rooms[0].roleIds, [lead]);
  assert.deepEqual(
    deliveries().map((m) => [m.roleId, m.delivery?.taskId, m.delivery?.phase]),
    [
      [lead, parent.id, 'assigned'],
      [lead, parent.id, 'report'],
    ],
  );
  assert.match(deliveries()[1].text, /버튼 위치/);
  assert.equal(
    s.rooms[0].messages.some((m) => ids.includes(m.roleId)),
    false,
  );
});

test('실패한 팀원과 성공한 팀원의 근거를 함께 팀장에게 전달한다', async (t) => {
  const { s, start, dispatch, call, deliveries } = await setup(t);
  await start();
  const [a, b] = await dispatch();
  a.reject(new Error('원본 누락'));
  b.resolve({ report: '대체안 확인' });
  const summary = await call(3);
  assert.match(summary.prompt, /원본 누락/);
  assert.match(summary.prompt, /대체안 확인/);
  summary.resolve({ report: '원본 누락으로 일부 미확인' });
  await waitUntil(() => !s.runners.size, '부분 보고');
  assert.equal(deliveries().length, 2);
  assert.match(deliveries()[1].text, /원본 누락/);
});

test('직속 팀원 중복, 외부 담당자, 임의 편집, 분담 누락은 첫 팀원이 실행되기 전에 차단한다', async (t) => {
  const { s, start, calls, call, jobs } = await setup(t);
  const [a, b] = jobs;
  const plans = [[a, a], [a, { ...b, id: 'developer' }], [a, { ...b, output: 'files' }], [a]];
  for (const [i, plan] of plans.entries()) {
    await start();
    (await call(i)).resolve({ report: JSON.stringify({ jobs: plan }) });
    await waitUntil(() => !s.runners.size, '잘못된 분담안 거부');
    assert.equal(calls.length, i + 1);
    assert.equal(s.tasks.length, i + 1);
    assert.equal(s.tasks[i].status, 'failed');
  }
});

test('팀원이 한 명인 팀도 팀장이 배정하고 수정 요청마다 새 제출 기록을 연결한다', async (t) => {
  const { s, start, dispatch, call, send, jobs, deliveries } = await setup(t, 1);
  await start();
  const [worker] = await dispatch();
  worker.resolve({ report: '최초 의견' });
  (await call(2)).resolve({ report: '최초 종합' });
  await waitUntil(() => !s.runners.size, '첫 보고');
  const parent = s.tasks[0];
  const first = [...parent.runs[0].team!.taskIds];
  await send({
    action: 'revise',
    id: parent.id,
    version: 1,
    feedback: '작은 화면도 검토',
    write: false,
  });
  const planner = await call(3);
  assert.match(planner.prompt, /작은 화면도 검토/);
  planner.resolve({ report: JSON.stringify({ jobs }) });
  (await call(4)).resolve({ report: '수정 의견' });
  (await call(5)).resolve({ report: '수정 종합' });
  await waitUntil(() => !s.runners.size, '두 번째 보고');
  assert.deepEqual(parent.runs[0].team?.taskIds, first);
  assert.equal(parent.runs[1].team?.taskIds.length, 1);
  assert.notDeepEqual(parent.runs[1].team?.taskIds, first);
  assert.deepEqual(
    deliveries().map((m) => m.delivery?.version),
    [1, 1, 2, 2],
  );
});

test('팀장 업무 중지는 실행 중인 팀원을 중지하고 종합 호출을 차단한다', async (t) => {
  const { s, start, send, dispatch, calls, deliveries } = await setup(t);
  await start();
  const workers = await dispatch();
  const parent = s.tasks[0];
  await send({ action: 'cancel', id: parent.id, version: 1 });
  await waitUntil(() => !s.runners.size, '팀 전체 종료');
  assert.ok(workers.every((w) => w.signal?.aborted));
  assert.ok(s.tasks.every((t) => t.status === 'cancelled'));
  assert.equal(calls.length, 3);
  assert.equal(deliveries().length, 2);
  assert.match(deliveries()[1].text, /중지/);
});

test('병렬 작업 중 재시작해도 같은 방에 팀장의 중단 보고를 한 번만 남긴다', async (t) => {
  const { s, base, start, dispatch } = await setup(t);
  const roomId = await start();
  await dispatch();
  const path = join(base, 'restart');
  await backup(s.db, path);
  for (let i = 0; i < 2; i++) {
    const copy = new Studio(path, { codexStatus: async () => ({ connected: false }) });
    try {
      assert.ok(copy.tasks.every((t) => t.status === 'failed'));
      const reports = copy.rooms
        .find((r) => r.id === roomId)!
        .messages.filter((m) => m.delivery?.phase === 'report');
      assert.equal(reports.length, 1);
      assert.equal(reports[0].delivery?.taskId, s.tasks[0].id);
      assert.match(reports[0].text, /중단/);
    } finally {
      await copy.shutdown();
    }
  }
});

test('같은 이름의 작업본을 병렬로 작성해도 제출 폴더와 원본이 섞이지 않는다', async (t) => {
  const { s, path, start, dispatch, jobs, call } = await setup(t);
  for (const job of jobs) {
    job.output = 'files';
    job.request = job.title + '의 버튼을 수정한다';
  }
  await start('전체 화면의 버튼을 수정해 줘');
  const workers = await dispatch();
  assert.notEqual(workers[0].cwd, workers[1].cwd);
  for (const [i, worker] of workers.entries()) {
    assert.equal(worker.write, true);
    assert.notEqual(worker.cwd, path);
    await writeFile(join(worker.cwd, 'menu.txt'), '시안 ' + i);
    worker.resolve({ report: '버튼 수정 ' + i });
  }
  const summary = await call(3);
  assert.equal(summary.write, false);
  summary.resolve({ report: '버튼 작업본 제출' });
  await waitUntil(() => !s.runners.size, '수정 결과 보고');
  assert.equal(s.tasks[0].status, 'review');
  assert.deepEqual(await readdir(path), []);
});

test('일상 대화에서 팀장이 질문하고 답을 받은 뒤에만 작업본과 검토를 나눈다', async (t) => {
  const { s, path, lead, start, send, jobs, call, calls, deliveries } = await setup(t);
  const topic = '객잔의 버튼이 너무 작아서 자꾸 잘못 누르게 되네';
  const question = '어느 화면의 버튼부터 키울까요?';
  const id = await start(topic);
  const first = await call(0);
  assert.equal(first.write, false);
  assert.match(first.prompt, /"action"\s*:\s*"ask"/);
  first.resolve({ report: JSON.stringify({ action: 'ask', text: question }) });
  await waitUntil(() => !s.runners.size, '팀장 질문');
  const room = () => s.snapshot().rooms.find((r) => r.id === id)!;
  assert.equal(room().question?.roleId, lead);
  assert.equal(room().question?.text, question);
  assert.equal(room().messages.at(-1)?.question, true);
  assert.equal(room().messages.at(-1)?.text, question);
  assert.equal(s.tasks.length, 0);
  assert.equal(calls.length, 1);

  const answer = '메인만, 버튼을 더 크게 했으면 좋겠어';
  await send({ action: 'say', id, text: answer });
  const next = await call(1);
  assert.equal(next.write, false);
  for (const line of [topic, question, answer]) assert.ok(next.prompt.includes(line));
  const work = '객잔 메인 화면의 버튼을 키운 작업본을 만들고 사용성을 검토한다';
  next.resolve({ report: JSON.stringify({ action: 'work', request: work, output: 'files' }) });
  const plan = await call(2);
  assert.equal(plan.write, false);
  assert.ok(plan.prompt.includes(work));
  assert.equal(room().question, undefined);
  assert.equal(s.tasks.length, 1);
  jobs[0].output = 'files';
  jobs[0].request = '객잔 메인 화면의 버튼을 키운다';
  jobs[1].request = '버튼의 최소 터치 영역을 검토한다';
  plan.resolve({ report: JSON.stringify({ jobs }) });
  await call(4);
  const workers = calls.slice(3, 5);
  assert.equal(workers.filter((w) => w.write).length, 1);
  const writer = workers.find((w) => w.write)!;
  assert.notEqual(writer.cwd, path);
  await writeFile(join(writer.cwd, 'menu.txt'), '버튼 크기 수정');
  writer.resolve({ report: '버튼 크기 수정' });
  workers.find((w) => !w.write)!.resolve({ report: '터치 영역 검토' });
  const summary = await call(5);
  assert.equal(summary.write, false);
  assert.match(summary.prompt, /버튼 크기 수정/);
  assert.match(summary.prompt, /터치 영역 검토/);
  summary.resolve({ report: '버튼 작업본과 터치 영역 기준을 정리했어요.' });
  await waitUntil(() => !s.runners.size, '대화에서 시작한 업무 보고');
  assert.deepEqual(
    deliveries().map((m) => m.delivery?.phase),
    ['assigned', 'report'],
  );
  assert.equal(s.tasks[0].status, 'review');
  assert.deepEqual(await readdir(path), []);
});

test('분담 중인 팀장이 질문하면 답변을 기다렸다가 같은 업무에서 분담을 재개한다', async (t) => {
  const { s, start, send, call, calls, jobs, deliveries } = await setup(t);
  const id = await start();
  const question = '첫 화면과 상세 화면 중 어디부터 볼까요?';
  (await call(0)).resolve({ report: JSON.stringify({ question }) });
  await waitUntil(() => !s.runners.size, '분담 보류');
  const parent = s.tasks[0];
  assert.equal(parent.status, 'waiting');
  assert.equal(s.rooms[0].question?.taskId, parent.id);
  assert.equal(s.rooms[0].question?.text, question);
  assert.equal(s.rooms[0].messages.at(-1)?.question, true);
  assert.equal(calls.length, 1);
  assert.equal(s.tasks.length, 1);

  await send({ action: 'say', id, text: '메인만' });
  const plan = await call(1);
  assert.ok(plan.prompt.includes(request));
  assert.match(plan.prompt, /메인만/);
  assert.equal(s.tasks.length, 1);
  assert.equal(s.tasks[0].id, parent.id);
  assert.equal(s.rooms[0].question, undefined);
  plan.resolve({ report: JSON.stringify({ jobs }) });
  await call(3);
  assert.equal(s.tasks.filter((x) => x.leadTaskId === parent.id).length, 2);
  calls[2].resolve({ report: '첫 화면 검토' });
  calls[3].resolve({ report: '메인 버튼 검토' });
  (await call(4)).resolve({ report: '메인만 검토했어요.' });
  await waitUntil(() => !s.runners.size, '답변 후 종합');
  assert.equal(s.tasks[0].status, 'review');
  assert.equal(parent.runs.length, 1);
  assert.deepEqual(
    deliveries().map((m) => [m.delivery?.taskId, m.delivery?.phase]),
    [
      [parent.id, 'assigned'],
      [parent.id, 'report'],
    ],
  );
});

test('일반 답변은 그대로 보여 주고 거절한 작업은 새로 배정하지 않는다', async (t) => {
  const { s, path, start, send, call, calls } = await setup(t);
  const id = await start('어떤 스타일이 어울릴까?');
  const text = '한지 질감이 어울려요.';
  (await call(0)).resolve({ report: JSON.stringify({ action: 'reply', text }) });
  await waitUntil(() => !s.runners.size, '일반 답변');
  assert.equal(s.rooms[0].messages.at(-1)?.text, text);
  assert.equal(s.rooms[0].question, undefined);
  assert.equal(s.tasks.length, 0);
  await send({ action: 'say', id, text: '지금 버튼이 좀 작은 것 같은데' });
  (await call(1)).resolve({ report: JSON.stringify({ action: 'ask', text: '버튼을 키울까요?' }) });
  await waitUntil(() => !s.runners.size, '수정 여부 질문');
  assert.ok(s.rooms[0].question);
  await send({ action: 'say', id, text: '아니, 취소해. 지금은 하지 마' });
  // Even a mistaken model decision must not override an explicit refusal.
  calls[2]?.resolve({
    report: JSON.stringify({ action: 'work', request: '버튼을 키운다', output: 'files' }),
  });
  await waitUntil(() => !s.runners.size, '작업 거절');
  assert.equal(s.tasks.length, 0);
  assert.equal(s.rooms[0].question, undefined);
  assert.ok(calls.every((c) => !c.write));
  assert.deepEqual(await readdir(path), []);
});

test('이전 설명의 레거시 삭제와 금지 영역을 작업 거절로 해석하지 않고, 후속 지시를 실무자에게 보낸다', async (t) => {
  const { s, send, start, call, jobs, deliveries } = await setup(t, 1);
  const brief =
    '레거시 코드를 걷어내고 JS를 TS로 전환한다. 삭제와 타입 전환을 분리하고 직군별 진입 문서에 금지 영역과 검사 절차를 적는다.';
  const id = await start(brief);
  (await call(0)).resolve({ report: '계획을 확인했어요.' });
  await waitUntil(() => !s.runners.size, '첫 대화 완료');
  for (const i of [1, 2]) {
    await send({ action: 'say', id, text: '저거를 작업하라고' });
    if (i === 1) await call(1);
  }
  const planner = await call(1);
  assert.ok(planner.prompt.includes(brief));
  assert.equal(s.tasks.length, 1);
  assert.equal(deliveries().length, 1);
  jobs[0].output = 'files';
  planner.resolve({ report: JSON.stringify({ jobs }) });
  const worker = await call(2);
  assert.equal(worker.write, true);
  assert.ok(worker.prompt.includes(brief));
  worker.resolve({ report: '작업본 작성 완료' });
  (await call(3)).resolve({ report: '종합 완료' });
  await waitUntil(() => !s.runners.size, '보고서 완료');
  assert.equal(s.tasks[0].status, 'review');
});

test('로컬 코드 정리 요청을 모델이 실제 편집으로 분류해도 팀에 전달한다', async (t) => {
  const { s, start, call } = await setup(t, 1);
  await start('이전에 제안했던 JS를 TS로 옮기는 것부터 하자');
  (await call(0)).resolve({
    report: JSON.stringify({
      action: 'work',
      request: '레거시 웹 코드 삭제 후보 조사 후 JS를 TS로 전환하고 문서에 금지 영역을 작성한다.',
      output: 'files',
    }),
  });
  const planner = await call(1);
  assert.ok(planner.prompt.includes('레거시 웹 코드'));
  assert.equal(s.tasks[0].origin?.files, true);
  assert.equal(s.tasks[0].origin?.team, true);
});

const photo = {
  name: '화면.png',
  dataUrl:
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
};

async function checkPhoto(call: Pending) {
  const { readFile } = await import('node:fs/promises');
  assert.equal(call.imagePaths?.length, 1);
  const file = call.imagePaths![0];
  assert.equal('data:image/png;base64,' + (await readFile(file)).toString('base64'), photo.dataUrl);
  return file;
}

test('사진만 전송해도 임시 파일을 전달하고 실행 후에는 메시지에서만 사진을 조회한다', async (t) => {
  const { s, send, lead, call } = await setup(t, 1);
  const id = await send({ action: 'room', title: '사진', roleIds: [lead], text: '', images: [photo] });
  const first = await call(0);
  const file = await checkPhoto(first);
  first.resolve({ report: JSON.stringify({ action: 'reply', text: '사진을 확인했어요.' }) });
  await waitUntil(() => !s.runners.size, '사진 답변');
  await assert.rejects(readdir(join(file, '..')), { code: 'ENOENT' });
  const snapshot = s.snapshot();
  const message = snapshot.rooms
    .find((r) => r.id === id)!
    .messages.find((m) => m.roleId === 'director')!;
  const image = message.images![0];
  assert.deepEqual(message.images, [{ id: image.id, name: photo.name }]);
  assert.ok(!JSON.stringify(snapshot).includes(photo.dataUrl));
  assert.equal(s.readChatImage(id, message.id, image.id), photo.dataUrl);
  assert.throws(() => s.readChatImage('other-room', message.id, image.id));
  assert.throws(() => s.readChatImage(id, message.id, 'other-image'));
});

test('형식이 다르거나 다섯 장 이상이면 대화와 실행 기록을 만들지 않는다', async (t) => {
  const { s, send, lead, calls } = await setup(t, 1);
  const input = { action: 'room', title: '사진', roleIds: [lead], text: '' };
  const invalid = { ...photo, dataUrl: photo.dataUrl.replace('image/png', 'image/jpeg') };
  await assert.rejects(send({ ...input, images: [invalid] }), /이미지 형식/);
  await assert.rejects(send({ ...input, images: Array(5).fill(photo) }), /4장/);
  assert.equal(s.rooms.length, 0);
  assert.equal(calls.length, 0);
});

test('대화 중 첨부한 사진을 팀장이 업무 분담할 때와 각 팀원이 작업할 때 읽을 수 있다', async (t) => {
  const { s, send, start, call, jobs } = await setup(t);
  const id = await start('어떤 스타일이 어울릴까?');
  (await call(0)).resolve({ report: JSON.stringify({ action: 'reply', text: '예시가 있나요?' }) });
  await waitUntil(() => !s.runners.size, '첫 대화');
  await send({ action: 'say', id, text: request, images: [photo] });
  const planner = await call(1);
  const files = [await checkPhoto(planner)];
  planner.resolve({ report: JSON.stringify({ jobs }) });
  for (const i of [2, 3]) {
    const worker = await call(i);
    files.push(await checkPhoto(worker));
    worker.resolve({ report: '화면 확인' });
  }
  assert.equal(new Set(files).size, 3);
  (await call(4)).resolve({ report: '화면 종합' });
  await waitUntil(() => !s.runners.size, '사진 업무 완료');
  for (const file of files) await assert.rejects(readdir(join(file, '..')), { code: 'ENOENT' });
});
