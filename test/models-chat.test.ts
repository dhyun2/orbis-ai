import type { TestContext } from 'node:test';
import { dispatchFixture, type Fields } from './fixture.ts';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { modelChoices } from '@studio/agents';
import { InputError, Studio } from '@studio/engine';

const codex = { provider: 'codex', model: 'sample-v2', effort: 'high' };
const claude = { provider: 'claude', model: 'sonnet', effort: '' };
const profile = { provider: 'codex', model: 'profile_v1', effort: 'low' };
const settings = ({
  provider,
  model,
  effort,
}: {
  provider?: string;
  model?: string;
  effort?: string;
}) => ({ provider, model, effort });

async function homeDir(t: TestContext) {
  const home = await mkdtemp(join(tmpdir(), 'studio-chat-models-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  return home;
}

test('로컬 모델 목록은 지정한 두 캐시에서 공개 모델의 표시 정보만 중복 없이 읽는다', async (t) => {
  const home = await homeDir(t);
  const cache = (name: string, models: unknown) =>
    writeFile(join(home, name), JSON.stringify({ account: 'private', models }));
  const listed = {
    slug: codex.model,
    visibility: 'list',
    display_name: '시험 모델',
    base_instructions: 'private',
    supported_reasoning_levels: [{ effort: 'high', description: 'private' }, { effort: 'unknown' }],
  };
  assert.deepEqual(modelChoices(home), []);
  await cache('models_cache.json', [
    listed,
    { ...listed, slug: 'secret', visibility: 'hide' },
    { ...listed, slug: '--bad' },
    null,
  ]);
  await cache('models_cache.codex_work_desktop.json', [
    { ...listed, display_name: '중복' },
    { slug: 'other', visibility: 'list' },
  ]);
  await cache('models_cache.extra.json', [{ ...listed, slug: 'extra' }]);
  const other = { id: 'other', name: 'other', efforts: [] };
  assert.deepEqual(modelChoices(home), [
    { id: codex.model, name: '시험 모델', efforts: ['high'] },
    other,
  ]);
  await writeFile(join(home, 'models_cache.json'), '{');
  assert.deepEqual(modelChoices(home), [{ id: codex.model, name: '중복', efforts: ['high'] }, other]);
});

async function fixture(t: TestContext) {
  const base = await mkdtemp(join(tmpdir(), 'studio-chat-profile-'));
  const prior = process.env.CODEX_HOME;
  process.env.CODEX_HOME = base;
  let studio!: Studio;
  t.after(async () => {
    if (prior === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = prior;
    await studio?.shutdown();
    await rm(base, { recursive: true, force: true });
  });
  const path = join(base, 'project');
  await mkdir(path);
  const calls: { provider: string; model?: string; effort?: string }[] = [];
  const online = { codex: true, claude: true };
  const run =
    (provider: string) =>
    async ({ model, effort }: { model?: string; effort?: string }) => {
      calls.push({ provider, model, effort });
      return { report: '검토 완료' };
    };
  async function restart() {
    await studio?.shutdown();
    studio = new Studio(join(base, 'data.sqlite'), {
      codexStatus: async () => ({ connected: online.codex }),
      claudeStatus: async () => ({ connected: online.claude }),
      runCodex: run('codex'),
      runClaude: run('claude'),
    });
    await studio.refresh();
  }
  await restart();
  const projectId = await studio.action({ action: 'register', path });
  const act = (action: string, fields: Fields = {}) =>
    dispatchFixture(studio, projectId, { action, ...fields });
  await act('provider', { roleId: 'planner', ...profile });
  const send = async (fields: Fields) => {
    const id = await act(fields.id ? 'say' : 'room', {
      title: '방향 결정',
      text: '의견을 알려줘',
      ...fields,
    });
    await flush();
    return id;
  };
  const snapshot = () => studio.snapshot();
  const room = (id: string) => snapshot().rooms.find((r) => r.id === id)!;
  const role = (id: string) =>
    settings(
      snapshot()
        .projects.find((p) => p.id === projectId)!
        .roles.find((r) => r.id === id)!,
    );
  return { send, calls, role, room, snapshot, online, restart };
}

test('1:1 채팅은 방별 모델을 재시작 후에도 유지하고 해제하면 직원 설정으로 돌아간다', async (t) => {
  const { send, calls, role, room, restart } = await fixture(t);
  const roleIds = ['planner'];
  const id = await send({ roleIds, models: { planner: claude } });
  await send({ roleIds });
  assert.deepEqual(calls, [claude, profile]);
  await restart();
  assert.deepEqual(room(id).models, { planner: claude });
  await send({ id });
  await send({ id, models: { planner: codex } });
  await send({ id, models: { planner: null } });
  await restart();
  assert.deepEqual(role('planner'), profile);
  assert.deepEqual(room(id).models, {});
  assert.deepEqual(calls, [claude, profile, claude, codex, profile]);
  assert.deepEqual(
    room(id)
      .messages.filter((m) => m.roleId === 'planner')
      .map(settings),
    [claude, claude, codex, profile],
  );
});

test('회의에서는 지명한 직원별로 다른 CLI와 모델을 사용하고 나머지 직원의 선택을 보존한다', async (t) => {
  const { send, calls, room, role } = await fixture(t);
  const developer = role('developer');
  const id = await send({
    roleIds: ['planner', 'developer'],
    models: { planner: codex, developer: claude },
  });
  assert.deepEqual(calls, [codex, claude]);
  await send({ id, roleIds: ['planner'], models: { planner: null } });
  await send({ id, roleIds: ['developer', 'planner'], mode: 'discussion' });
  assert.deepEqual(calls, [codex, claude, profile, claude, profile]);
  assert.deepEqual(room(id).models, { developer: claude });
  assert.deepEqual(
    room(id)
      .messages.filter((m) => m.roleId !== 'director')
      .map(settings),
    calls,
  );
  assert.deepEqual(role('developer'), developer);
  assert.deepEqual(role('planner'), profile);
});

test('잘못된 모델과 미연결 CLI는 실행·새 메시지·기존 모델 변경 전에 거부한다', async (t) => {
  const { send, calls, room, snapshot, online, restart } = await fixture(t);
  const roleIds = ['planner', 'developer'];
  for (const models of [
    [],
    'wrong',
    { planner: {} },
    { planner: { provider: 'other' } },
    { planner: { ...claude, effort: 'high' } },
    { planner: { ...codex, model: '--bad' } },
    { planner: { ...codex, effort: 'unknown' } },
    { qa_reviewer: codex },
  ]) {
    await assert.rejects(send({ roleIds, models }), InputError);
  }
  assert.deepEqual(snapshot().rooms, []);
  assert.deepEqual(calls, []);
  const id = await send({ roleIds, models: { planner: codex, developer: claude } });
  online.claude = false;
  await restart();
  const previous = structuredClone(room(id));
  await assert.rejects(send({ id, roleIds: ['planner'], models: { developer: null } }), InputError);
  await assert.rejects(send({ id, models: { planner: null } }), /Claude Code/);
  await assert.rejects(send({ roleIds, models: { planner: claude } }), /Claude Code/);
  assert.deepEqual(room(id), previous);
  assert.deepEqual(calls, [codex, claude]);
  await send({ id, roleIds: ['planner'] });
  assert.deepEqual(calls, [codex, claude, codex]);
  online.codex = false;
  online.claude = true;
  await restart();
  await assert.rejects(send({ id, roleIds: ['planner'] }), /Codex/);
  await send({ id, roleIds: ['planner'], models: { planner: claude } });
  assert.deepEqual(calls, [codex, claude, codex, claude]);
});
