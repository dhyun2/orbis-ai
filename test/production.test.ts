import type { TestContext } from 'node:test';
import { dispatchFixture, type Fields } from './fixture.ts';
import type { AgentResult, AgentRequest } from '@studio/agents';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as flush } from 'node:timers/promises';
import { backup } from 'node:sqlite';
import { Studio, InputError } from '@studio/engine';
import { mergeState } from '@studio/contracts';

const selection = JSON.stringify({
  ids: ['planner', 'developer', 'qa_reviewer', 'producer', 'unknown'],
  reason: '다른 두 관점',
});
const jobs = JSON.stringify({
  decision: '기획과 검증 분리',
  jobs: [
    { id: 'planner', title: '설계', request: '기획 지시 A' },
    { id: 'developer', title: '구현 확인', request: '개발 지시 B' },
  ],
});
async function setup(t: TestContext) {
  const temp = await mkdtemp(join(tmpdir(), 'studio-producer-'));
  const path = join(temp, 'app');
  await mkdir(path);
  const calls: (AgentRequest & {
    provider: string;
    answer: (report: string) => void;
    fail: (error: unknown) => void;
  })[] = [];
  const instances: Studio[] = [];
  function runner(provider: string) {
    return (opts: AgentRequest) => {
      const { promise, resolve, reject } = Promise.withResolvers<AgentResult>();
      calls.push({
        ...opts,
        provider,
        fail: reject,
        answer: (report) => resolve({ report, usage: { input_tokens: 99, output_tokens: 3 } }),
      });
      const signal = opts.signal;
      assert(signal);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      return promise;
    };
  }
  const open = (name = 'data') => {
    const s = new Studio(join(temp, name), {
      codexStatus: async () => ({ connected: true }),
      claudeStatus: async () => ({ connected: true }),
      runCodex: runner('codex'),
      runClaude: runner('claude'),
    });
    instances.push(s);
    return s;
  };
  t.after(async () => {
    for (const s of instances) await s.shutdown();
    await rm(temp, { recursive: true, force: true });
  });
  const s = open();
  await s.refresh();
  const projectId = await s.action({ action: 'register', path });
  const act = (action: string, fields: Fields = {}) =>
    dispatchFixture(s, projectId, { action, ...fields });
  const start = (fields: Fields = {}) =>
    act('mission', {
      title: '첫 플레이',
      request: '첫 전투를 검토해 주세요.',
      limit: 2,
      interval: 15,
      ...fields,
    });
  async function answer(index: number, value: string) {
    calls[index].answer(value);
    await flush();
  }
  const state = () => s.snapshot();
  const m = () => state().missions[0];
  const meeting = async () => {
    await answer(0, selection);
    await answer(1, '첫 독립 비밀');
    await answer(2, '다른 의견');
    await answer(3, '상호 검토 하나');
    await answer(4, '상호 검토 둘');
  };
  return { s, open, path, temp, calls, act, start, answer, state, m, meeting };
}

test('선정→독립 회의→상호 토론→병렬 배정→동시 제출→종합보고를 한 번씩만 실행한다', async (t) => {
  const { s, calls, act, start, answer, state, m } = await setup(t);
  await act('provider', { roleId: 'planner', provider: 'claude' });
  const initial = structuredClone(state());
  const id = await start();
  assert.equal(calls.length, 1);
  assert.match(calls[0].prompt, /qa_reviewer/);
  assert.equal(state().tasks.length, 0);
  await assert.rejects(start(), InputError);
  await assert.rejects(act('reload'), InputError);
  await answer(0, '```json\n' + selection + '\n```');
  const room = state().rooms[0];
  assert.deepEqual(room.roleIds, ['producer', 'planner', 'developer']);
  assert.equal(room.managed, true);
  assert.equal(room.missionId, id);
  for (const action of ['invite', 'say', 'stopRoom'])
    await assert.rejects(
      act(action, { id: room.id, roleIds: ['qa_reviewer'], text: '중간 개입' }),
      InputError,
    );
  assert.equal(calls[1].provider, 'claude');
  await answer(1, '첫 독립 비밀');
  assert.equal(calls[2].provider, 'codex');
  assert.notEqual(calls[1].cwd, calls[2].cwd);
  assert.doesNotMatch(calls[2].prompt, /첫 독립 비밀/);
  await answer(2, '다른 의견');
  assert.match(calls[3].prompt, /첫 독립 비밀/);
  assert.match(calls[3].prompt, /다른 의견/);
  assert.equal(room.messages[3].roleId, 'producer');
  await answer(3, '첫 반례');
  assert.match(calls[4].prompt, /첫 반례/);
  await answer(4, '둘째 반례');
  assert.match(calls[5].prompt, /둘째 반례/);
  await answer(5, jobs);
  assert.equal(room.messages.at(-1)!.mode, 'dispatch');
  assert.equal(m().stage, 'working');
  assert.equal(state().tasks.length, 2);
  assert.equal(calls.length, 8);
  assert.match(calls[6].prompt, /기획 지시 A/);
  assert.doesNotMatch(calls[6].prompt, /개발 지시 B|첫 독립 비밀/);
  assert.match(calls[7].prompt, /개발 지시 B/);
  assert(calls[6].onEvent);
  calls[6].onEvent({ kind: 'progress', text: '조사 중' });
  await act('checkMission', { id });
  assert.equal(m().checks[0].rows[0].activity, '조사 중');
  assert.equal(m().checks[0].rows.length, 2);
  await assert.rejects(act('cancel', { id: m().taskIds[0], version: 1 }), InputError);
  calls[6].answer('기획 근거');
  calls[7].answer('개발 근거');
  await flush();
  assert.equal(m().stage, 'summarizing');
  assert.equal(m().status, 'running');
  assert.equal(calls.length, 9);
  assert.equal(
    calls.every((c) => !c.write),
    true,
  );
  assert.match(calls[8].prompt, /기획 근거/);
  assert.match(calls[8].prompt, /개발 근거/);
  await answer(8, '종합 결과');
  assert.equal(m().status, 'review');
  assert.equal(m().usage.length, 2);
  assert.equal(m().partial, 0);
  assert.equal(room.managed, false);
  assert.equal(state().tasks.filter((x) => x.status === 'submitted').length, 2);
  assert.equal(state().tasks.filter((x) => x.status === 'review').length, 1);
  assert.deepEqual(mergeState(initial, s.snapshot(initial.generation)).missions, state().missions);
  assert.equal(s.production.timers.size, 0);
  await act('accept', { id: m().reportId, version: 1 });
  assert.equal(m().status, 'accepted');
  await assert.rejects(act('checkMission', { id }), InputError);
  assert.equal(calls.length, 9);
});

test('설정한 주기에 따라 로컬 점검만 하고 오래된 내역은 버리며 전체 중지 시 후속 실행을 막는다', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { s, calls, start, act, m, answer, state } = await setup(t);
  const id = await start();
  t.mock.timers.tick(14999);
  assert.equal(m().checkCount, 0);
  t.mock.timers.tick(1);
  assert.equal(m().checkCount, 1);
  assert.equal(m().checks[0].kind, '자동');
  t.mock.timers.tick(65 * 15000);
  assert.equal(m().checks.length, 60);
  assert.equal(calls.length, 1);
  await answer(0, selection);
  await act('stopMission', { id });
  await flush();
  assert.equal(calls[1].signal?.aborted, true);
  assert.equal(m().status, 'cancelled');
  assert.equal(state().rooms[0].status, 'cancelled');
  assert.equal(state().rooms[0].managed, false);
  assert.equal(s.production.timers.size, 0);
  t.mock.timers.tick(60000);
  assert.equal(m().checkCount, 66);
  assert.equal(calls.length, 2);
});

test('잘못된 선정과 잘못된 배분은 실행하지 않고 진단을 남긴다', async (t) => {
  const { start, answer, m, state, calls } = await setup(t);
  await assert.rejects(start({ limit: 18 }), InputError);
  await assert.rejects(start({ editorId: 'developer', scope: '미지정' }), InputError);
  await start();
  await answer(0, '{"ids":["unknown","producer","planner","planner"]}');
  assert.equal(m().status, 'failed');
  assert.equal(state().rooms.length, 0);
  await start();
  await answer(1, selection);
  for (let i = 2; i <= 5; i++) await answer(i, '답변');
  await answer(6, '{"jobs":[{"id":"planner","title":"틀린 배정","request":"첫 업무"}]}');
  assert.equal(state().tasks.length, 0);
  assert.equal(m().status, 'failed');
  assert.equal(state().rooms[0].managed, false);
  assert.equal(calls.length, 7);
});

test('한 담당의 실패도 종합보고에 전달하고 재시작은 중단된 회의를 다시 실행하지 않는다', async (t) => {
  const { calls, s, open, temp, start, meeting, answer, m } = await setup(t);
  await start();
  await meeting();
  await backup(s.db, join(temp, 'interrupted'));
  const recovered = open('interrupted').snapshot();
  assert.equal(recovered.missions[0].status, 'failed');
  assert.equal(recovered.rooms[0].managed, false);
  assert.equal(calls.length, 6);
  await answer(5, jobs);
  calls[6].fail(Error('담당 검증 실패'));
  await answer(7, '성공한 결과');
  assert.equal(m().partial, 1);
  assert.match(calls[8].prompt, /담당 검증 실패/);
  assert.match(calls[8].prompt, /성공한 결과/);
  await answer(8, '일부 미확인');
  assert.equal(m().status, 'review');
});

test('명시한 작업 영역의 담당자 한 명에게만 쓰기를 허용하고 다른 직원과 총괄은 읽기만 한다', async (t) => {
  const { calls, path, start, act, meeting, answer, m } = await setup(t);
  await mkdir(join(path, 'src'));
  await act('bind', { path: 'src', roleId: 'developer' });
  await start({ editorId: 'developer', scope: 'src' });
  await meeting();
  await answer(5, jobs);
  for (let i = 0; !calls[6] && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(calls[6].write, true);
  assert.notEqual(calls[6].cwd, path);
  assert.equal(calls.length, 7);
  await writeFile(join(calls[6].cwd, 'local.txt'), '담당 변경');
  calls[6].answer('코드 수정');
  for (let i = 0; !calls[7] && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(await readFile(join(path, 'src', 'local.txt'), 'utf8'), '담당 변경');
  await answer(7, '검토 결과');
  await answer(8, '종합');
  assert.equal(calls.filter((c) => c.write).length, 1);
  assert.equal(m().status, 'review');
});
