import type { AgentConfig } from '@studio/contracts';
import type { AgentRequest } from '@studio/agents';
import { dispatchFixture, type Fields } from './fixture.ts';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { InputError, Studio } from '@studio/engine';
import { waitUntil } from './wait.ts';

const defaults = { provider: 'codex', model: '', effort: '' };
const codex = { provider: 'codex', model: 'test.MODEL_v1-2', effort: 'xhigh' };
const claude = { provider: 'claude', model: 'sonnet', effort: '' };
const settings = ({ provider, model, effort }: AgentConfig) => ({ provider, model, effort });

async function fixture(t: test.TestContext) {
  const base = await mkdtemp(join(tmpdir(), 'studio-config-'));
  const calls: (Pick<AgentRequest, 'model' | 'effort'> & { provider: string })[] = [];
  const reports: string[] = [];
  const runner =
    (provider: string) =>
    async ({ model, effort }: AgentRequest) => {
      calls.push({ provider, model, effort });
      return { report: reports.shift() ?? '검토 완료' };
    };
  const open = () =>
    new Studio(join(base, 'studio.sqlite'), {
      codexStatus: async () => ({ connected: true }),
      claudeStatus: async () => ({ connected: true }),
      runCodex: runner('codex'),
      runClaude: runner('claude'),
    });
  let studio = open();
  t.after(async () => {
    await studio.shutdown();
    await rm(base, { recursive: true, force: true });
  });
  const register = async (name: string) => {
    const path = join(base, name);
    await mkdir(path);
    return studio.action({ action: 'register', path });
  };
  const projectId = await register('first');
  await studio.refresh();
  type Action = 'task' | 'mission' | 'role' | 'provider' | 'reload' | 'revise' | 'room';
  const act = (action: Action, fields: Fields = {}) =>
    dispatchFixture(studio, projectId, { action, ...fields });
  const snapshot = () => studio.snapshot();
  const role = (id: string, project = projectId) => {
    const member = snapshot()
      .projects.find((p) => p.id === project)
      ?.roles.find((r) => r.id === id);
    assert(member);
    return settings(member);
  };
  const restart = async () => {
    await studio.shutdown();
    studio = open();
    await studio.refresh();
  };
  return { act, role, register, calls, reports, snapshot, restart, studio, projectId };
}

test('직원별 설정을 프로젝트별로 보존하고 실행기만 바꾸면 이전 모델과 추론 강도를 지운다', async (t) => {
  const { act, role, register, restart } = await fixture(t);
  const other = await register('second');
  const roleId = 'developer';
  await act('provider', { roleId, ...codex });
  const child = await act('role', {
    name: '리뷰',
    parentId: roleId,
    description: '화면 점검',
    ...claude,
  });
  await act('reload');
  await restart();
  await act('reload');
  assert.deepEqual(role(roleId), codex);
  assert.deepEqual(role(roleId, other), defaults);
  assert.deepEqual(role(child), claude);
  await act('provider', { roleId, provider: 'claude' });
  assert.deepEqual(role(roleId), { ...defaults, provider: 'claude' });
  await act('provider', { roleId: child, ...codex });
  await act('provider', { roleId: child, ...defaults });
  assert.deepEqual(role(child), defaults);
});

test('모델 설정 전 저장된 프로젝트와 실행 기록은 기존 CLI와 기본 모델을 사용한다', async (t) => {
  const { act, role, restart, studio, projectId, snapshot } = await fixture(t);
  const roleId = 'planner';
  await act('provider', { roleId, provider: 'claude' });
  await act('task', { roleId, title: '일정', request: '일정 검토' });
  await flush();
  const project = studio.project(projectId);
  delete project.modelSettings;
  for (const r of [...project.roles, studio.tasks[0].runs[0].role]) {
    delete r.model;
    delete r.effort;
  }
  studio.save('project', project);
  studio.save('task', studio.tasks[0]);
  await restart();
  await act('reload');
  const legacy = { ...defaults, provider: 'claude' };
  assert.deepEqual(role(roleId), legacy);
  assert.deepEqual(settings(snapshot().tasks[0].runs[0]), legacy);
});

test('잘못된 CLI, 모델 ID와 추론 강도를 등록·변경 전에 거부한다', async (t) => {
  const { act, role, snapshot } = await fixture(t);
  const roleId = 'planner';
  const model = 'a'.repeat(96);
  for (const effort of ['low', 'medium', 'high', 'xhigh']) {
    await act('provider', { roleId, provider: 'codex', model, effort });
    assert.deepEqual(role(roleId), { provider: 'codex', model, effort });
  }
  const previous = structuredClone(snapshot());
  for (const invalid of [
    { provider: 'other' },
    { provider: null },
    ...['--help', ' space', 'x y', 'a/b', 'a\n', '.a', 'x'.repeat(97), null, 1, ['model']].map(
      (model) => ({ model }),
    ),
    ...['max', 'HIGH', null, ['low']].map((effort) => ({ effort })),
    { provider: 'claude', effort: 'low' },
  ]) {
    const data = { ...defaults, ...invalid };
    await assert.rejects(act('provider', { roleId, ...data }), InputError);
    await assert.rejects(act('role', { name: '리뷰', description: '점검', ...data }), InputError);
  }
  assert.deepEqual(snapshot(), previous);
});

test('편집, 재검토, 회의에 담당자별 옵션을 넘기고 매 차수의 설정을 기록한다', async (t) => {
  const { act, calls, snapshot, restart } = await fixture(t);
  const roleId = 'developer';
  await act('provider', { roleId, ...codex });
  const id = await act('task', { roleId, title: '수정', request: '입력 확인', write: true });
  await waitUntil(
    () => snapshot().tasks.find((t) => t.id === id)?.status === 'review',
    '개인 폴더 편집 결과를 기다리다 시간이 초과됐습니다.',
  );
  assert.deepEqual(calls, [codex]);
  await act('provider', { roleId, ...claude });
  await act('revise', { id, version: 1, feedback: '한 번 더 확인' });
  await flush();
  await act('room', { roleIds: [roleId], title: '일정', text: '일정 논의' });
  await flush();
  assert.deepEqual(calls, [codex, claude, claude]);
  await restart();
  const runs = snapshot().tasks[0].runs;
  assert.deepEqual(runs.map(settings), [codex, claude]);
  assert.ok(runs.every((r) => !('role' in r)));
});

test('총괄 선정·배분·종합과 팀원 회의·제출에 각 직원의 설정을 사용한다', async (t) => {
  const { act, calls, reports, snapshot } = await fixture(t);
  const lead = { ...codex, model: 'leader', effort: 'medium' };
  await act('provider', { roleId: 'producer', ...lead });
  await act('provider', { roleId: 'planner', ...claude });
  await act('provider', { roleId: 'developer', ...codex });
  const ids = ['planner', 'developer'];
  reports.push(
    JSON.stringify({ ids }),
    '의견 A',
    '의견 B',
    '토론 B',
    '토론 A',
    JSON.stringify({ jobs: ids.map((id) => ({ id, title: id, request: '검토' })) }),
  );
  await act('mission', { title: '화면', request: '첫 화면 검토', limit: 2 });
  await flush();
  assert.equal(snapshot().missions[0].status, 'review');
  // The second meeting round deliberately reverses the speaker order.
  assert.deepEqual(calls, [lead, claude, codex, codex, claude, lead, claude, codex, lead]);
});
