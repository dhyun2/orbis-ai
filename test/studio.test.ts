import type { TestContext } from 'node:test';
import { dispatchFixture, type Fields, type Pending } from './fixture.ts';
import type { AgentResult } from '@studio/agents';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup } from 'node:sqlite';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { InputError, Studio } from '@studio/engine';
import { waitUntil } from './wait.ts';

// Every run stays pending until a test supplies its result or Studio aborts it.
// Both CLI entry points are fakes, including during database recovery.
async function fixture(t: TestContext) {
  const base = await mkdtemp(join(tmpdir(), 'studio-test-'));
  const root = join(base, 'project');
  await mkdir(root);
  const file = join(base, 'studio.sqlite');
  const calls: Pending[] = [];
  const instances = new Set<Studio>();
  const open = (path = file) => {
    const studio = new Studio(path, {
      codexStatus: async () => ({ connected: true, auth: 'ChatGPT', version: 'test' }),
      runCodex(options) {
        const { promise, resolve, reject } = Promise.withResolvers<AgentResult>();
        calls.push({ ...options, resolve, reject });
        options.signal!.addEventListener('abort', () => reject(options.signal!.reason), { once: true });
        return promise;
      },
    });
    instances.add(studio);
    return studio;
  };
  const close = async (studio: Studio) => {
    instances.delete(studio);
    await studio.shutdown();
  };
  t.after(async () => {
    for (const studio of instances) await close(studio);
    await rm(base, { recursive: true, force: true });
  });
  const studio = open();
  const projectId = await studio.action({ action: 'register', path: root });
  const send = (fields: Fields) => dispatchFixture(studio, projectId, fields);
  const assign = (title: string, fields: Fields = {}) =>
    send({
      action: 'task',
      title,
      roleId: 'developer',
      request: '첫 동작을 점검해 주세요.',
      ...fields,
    });
  const task = (id: string) => studio.snapshot().tasks.find((x) => x.id === id)!;
  return { base, root, open, close, studio, calls, projectId, send, assign, task };
}

test('폴더 중복과 역할 중복을 막고 사용자 역할, v1·v2 보고서와 채택을 재시작 후에도 유지한다', async (t) => {
  const { studio, root, base, open, close, assign, send, calls, task } = await fixture(t);
  const alias = join(base, 'alias');
  await symlink(root, alias, 'dir');
  await assert.rejects(studio.action({ action: 'register', path: alias }), InputError);
  const role = {
    action: 'role',
    name: '입력 담당',
    description: '터치 검토',
    instructions: '지연을 측정한다.',
  };
  const roleId = await send(role);
  await assert.rejects(send(role), InputError);
  await send({ action: 'refresh' });
  const id = await assign('이동 점검', { roleId });
  assert.equal(calls[0].cwd, await realpath(root));
  assert.equal(calls[0].write, false);
  assert.match(calls[0].prompt, /지연을 측정한다/);
  calls[0].onEvent!({ kind: 'command', text: '측정 중' });
  const usage = { input_tokens: 32, output_tokens: 12 };
  calls[0].resolve({ report: '시작 시점 확인', threadId: 'v1', usage });
  await flush();
  assert.equal(task(id).status, 'review');
  const revise = { action: 'revise', id, version: 1, feedback: '종료 시점도 확인해 줘' };
  await send(revise);
  await assert.rejects(send(revise), InputError);
  assert.equal(calls.length, 2);
  for (const text of ['첫 동작', '시작 시점 확인', revise.feedback])
    assert.ok(calls[1].prompt.includes(text));
  calls[1].resolve({ report: '종료 시점 확인', threadId: 'v2' });
  await flush();
  await assert.rejects(send({ action: 'accept', id, version: 1 }), InputError);
  await send({ action: 'accept', id, version: 2 });
  await assert.rejects(send({ action: 'accept', id, version: 2 }), InputError);
  await close(studio);
  const reopened = open();
  const saved = reopened.snapshot();
  const [record] = saved.tasks;
  assert.equal(record.status, 'accepted');
  assert.ok(record.acceptedAt);
  assert.deepEqual(
    record.runs.map((r) => r.report),
    ['시작 시점 확인', '종료 시점 확인'],
  );
  assert.equal(record.runs[0].events[0].text, '측정 중');
  assert.deepEqual(record.runs[0].usage, usage);
  assert.equal(record.runs[1].feedback, revise.feedback);
  assert.equal(record.runs[1].version, 2);
  assert.equal(saved.projects[0].roles.find((r) => r.id === roleId)!.name, role.name);
  assert.ok(saved.projects[0].roles.every((r) => !('instructions' in r)));
  assert.ok(record.runs.every((r) => !('role' in r)));
  assert.equal(calls.length, 2);
  await reopened.refresh();
  await reopened.action({
    action: 'revise',
    projectId: record.projectId,
    id,
    version: 2,
    feedback: '기기별 차이 검토',
  });
  const third = reopened.snapshot().tasks[0];
  assert.equal(third.runs[1].acceptedAt, record.acceptedAt);
  assert.equal(third.acceptedAt, undefined);
  assert.equal(third.runs[2].acceptedAt, undefined);
  assert.match(calls[2].prompt, /종료 시점 확인/);
});

test('미연결 상태, 검토 역할, 게임 원본과 그 하위 폴더의 편집 요청을 실행 전에 거절한다', async (t) => {
  const { studio, root, assign, send, calls } = await fixture(t);
  await assert.rejects(assign('연결 전'), InputError);
  await studio.refresh();
  await assert.rejects(assign('검토자 요청', { roleId: 'qa_reviewer', write: true }), InputError);
  await mkdir(join(root, '.git'));
  await mkdir(join(root, 'tools'));
  for (const name of ['studio.py', 'roles.py']) await writeFile(join(root, 'tools', name), '');
  // Guard must be checked at assignment, even when the folder changed after registration.
  const child = await studio.action({ action: 'register', path: join(root, 'tools') });
  await assert.rejects(assign('원본', { write: true }), InputError);
  await assert.rejects(assign('하위', { projectId: child, write: true }), InputError);
  assert.equal(calls.length, 0);
  assert.equal(studio.snapshot().tasks.length, 0);
  const id = await assign('검토');
  calls[0].resolve({ report: '읽기 완료' });
  await flush();
  await assert.rejects(
    send({ action: 'revise', id, version: 1, write: true, feedback: '수정' }),
    InputError,
  );
  assert.equal(calls.length, 1);
  assert.equal(studio.snapshot().tasks[0].runs.length, 1);
});

test('같은 업무의 중복 실행을 막고 겹치는 폴더의 편집과 검토를 직렬화하며 대기와 실행을 각각 취소한다', async (t) => {
  const { studio, root, assign, send, task, calls } = await fixture(t);
  const nested = join(root, 'nested');
  await mkdir(nested);
  const child = await studio.action({ action: 'register', path: nested });
  await studio.refresh();
  const writer = await assign('수정', { write: true });
  await waitUntil(() => calls.length > 0, '편집 실행기가 시작되지 않았습니다.');
  assert.equal(calls[0].write, true);
  await assert.rejects(assign('  수정  ', { write: true }), InputError);
  const skipped = await assign('취소할 검토', { roleId: 'qa_reviewer' });
  const next = await assign('하위 폴더 기획', { roleId: 'planner', projectId: child });
  assert.equal(task(skipped).status, 'queued');
  assert.equal(task(next).status, 'queued');
  await send({ action: 'cancel', id: skipped, version: 1 });
  assert.equal(task(skipped).status, 'cancelled');
  assert.equal(calls.length, 1);
  await send({ action: 'cancel', id: writer, version: 1 });
  await waitUntil(() => calls.length > 1, '편집 취소 후 다음 업무가 시작되지 않았습니다.');
  assert.equal(calls[0].signal!.aborted, true);
  assert.equal(task(writer).status, 'cancelled');
  assert.equal(task(next).status, 'running');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].cwd, await realpath(nested));
  calls[1].resolve({ report: '검토 완료' });
  await flush();
  assert.equal(task(next).status, 'review');
  assert.equal(calls.length, 2);
});

test('독립 검토는 세 건까지만 병렬 실행하며 실패 후 대기 업무를 시작한다', async (t) => {
  const { studio, assign, calls, task } = await fixture(t);
  await studio.refresh();
  const ids: string[] = [];
  for (const roleId of ['producer', 'developer', 'planner', 'qa_reviewer']) {
    ids.push(await assign(roleId, { roleId }));
  }
  assert.equal(calls.length, 3);
  assert.equal(task(ids[3]).status, 'queued');
  calls[1].resolve({ report: '   ' });
  await flush();
  assert.equal(task(ids[1]).status, 'failed');
  assert.ok(task(ids[1]).runs[0].error);
  assert.equal(calls.length, 4);
  assert.equal(task(ids[3]).status, 'running');
});

test('같은 프로젝트에서 한 담당의 동시 수행을 막되 별도 프로젝트의 편집은 허용한다', async (t) => {
  const { studio, base, assign, calls, task } = await fixture(t);
  const peer = join(base, 'project-2');
  await mkdir(peer);
  const projectId = await studio.action({ action: 'register', path: peer });
  await studio.refresh();
  const first = await assign('입력');
  const waiting = await assign('출력');
  const other = await assign('입력', { projectId, write: true });
  assert.equal(task(first).status, 'running');
  assert.equal(task(waiting).status, 'queued');
  assert.equal(task(other).status, 'running');
  await waitUntil(() => calls.length > 1, '별도 프로젝트 편집이 시작되지 않았습니다.');
  assert.equal(task(other).desk, true);
  assert.equal(calls[1].write, true);
  assert.notEqual(calls[1].cwd, await realpath(peer));
  assert.notEqual(calls[1].cwd, calls[0].cwd);
  assert.equal(task(waiting).status, 'queued');
  calls[0].resolve({ report: '확인 완료' });
  await flush();
  assert.equal(task(waiting).status, 'running');
  assert.equal(calls.length, 3);
});

test('미정산을 지출로 한 번만 전환하고 원래 날짜와 업무를 보존하며 무효 처리를 저장한다', async (t) => {
  const { studio, open, close, base, projectId, assign, send } = await fixture(t);
  await studio.refresh();
  const taskId = await assign('일러스트 작업');
  const other = join(base, 'other');
  await mkdir(other);
  const otherId = await studio.action({ action: 'register', path: other });
  const entry = {
    action: 'entry',
    type: 'pending',
    amount: 12000,
    taskId,
    note: '일러스트',
    date: '2024-02-29',
  };
  for (const amount of [0, -1, 1.5, true, [500], '2e3', '0x10', '100.00']) {
    await assert.rejects(send({ ...entry, amount }), InputError);
  }
  for (const invalid of [{ date: '2025-02-29' }, { projectId: otherId }]) {
    await assert.rejects(send({ ...entry, ...invalid }), InputError);
  }
  const id = await send(entry);
  assert.equal(studio.snapshot().entries[0].type, 'pending');
  await assert.rejects(send({ action: 'settle', id, projectId: otherId }), InputError);
  await send({ action: 'settle', id });
  await assert.rejects(send({ action: 'settle', id }), InputError);
  const second = await send({ ...entry, type: 'income', amount: '300' });
  assert.equal(studio.snapshot().entries.find((e) => e.id === second)!.amount, 300);
  await send({ action: 'void', id: second });
  await assert.rejects(send({ action: 'void', id: second }), InputError);
  await close(studio);
  const entries = open().snapshot().entries;
  assert.equal(entries.length, 1);
  const [paid] = entries;
  assert.equal(paid.id, id);
  assert.equal(paid.projectId, projectId);
  assert.equal(paid.taskId, taskId);
  assert.equal(paid.type, 'expense');
  assert.equal(paid.amount, entry.amount);
  assert.equal(paid.dueDate, entry.date);
  assert.ok(paid.settledAt);
});

test('비정상 종료 시 실행·대기 중이던 요청을 실패로 복구하고 자동으로 재실행하지 않는다', async (t) => {
  const { base, studio, close, open, assign, calls, projectId } = await fixture(t);
  await studio.refresh();
  const id = await assign('진행 중', { write: true });
  const queued = await assign('대기 중');
  await waitUntil(() => calls.length > 0, '복구할 편집 실행기가 시작되지 않았습니다.');
  assert.equal(calls.length, 1);
  // Capture the committed database before graceful shutdown can mark the running call cancelled.
  const path = join(base, 'interrupted.sqlite');
  await backup(studio.db, path);
  await close(studio);
  const recovered = open(path);
  await recovered.refresh();
  for (const task of recovered.snapshot().tasks) {
    assert.equal(task.status, 'failed');
    assert.equal(task.runs[0].status, 'failed');
    assert.ok(task.runs[0].ended && task.runs[0].error);
  }
  assert.equal(calls.length, 1);
  await recovered.action({ action: 'revise', id, projectId, version: 1, feedback: '파일 상태만 확인' });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].write, false);
  assert.equal(recovered.snapshot().tasks.find((t) => t.id === queued)!.status, 'failed');
});

test('변경분 전송과 단방향 갱신은 오래된 이벤트와 거래 취소를 처리한다', async (t) => {
  const { mergeState } = await import('@studio/contracts');
  const { studio, send, assign, calls } = await fixture(t);
  await studio.refresh();
  const origin = structuredClone(studio.snapshot());
  const id = await assign('진행');
  const delta = structuredClone(studio.snapshot(origin.generation));
  assert.equal(delta.projects.length, 0);
  assert.equal(delta.tasks[0].id, id);
  const first = mergeState(origin, delta);
  assert.equal(first.projects, origin.projects);
  calls[0].resolve({ report: '보고' });
  await flush();
  const entry = await send({
    action: 'entry',
    note: '시험',
    date: '2026-06-01',
    type: 'expense',
    amount: 300,
  });
  const next = mergeState(first, structuredClone(studio.snapshot(first.generation)));
  assert.equal(next.tasks[0].status, 'review');
  assert.equal(next.entries.length, 1);
  await send({ action: 'void', id: entry });
  const final = mergeState(next, studio.snapshot(next.generation));
  assert.deepEqual(final.entries, []);
  assert.equal(final, mergeState(final, delta));
});
