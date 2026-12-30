import type { TestContext } from 'node:test';
import { dispatchFixture, type Fields } from './fixture.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, realpath, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { Studio, InputError } from '@studio/engine';
import { cleanTrees } from '@studio/workspace';

async function fixture(
  t: TestContext,
  { dirty = false, verdict = 'pass', violation = false, invalid = false, hold = false } = {},
) {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'studio-development-')));
  const root = join(temp, 'small project');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  env.GIT_CONFIG_NOSYSTEM = '1';
  env.GIT_CONFIG_GLOBAL = process.platform === 'win32' ? 'NUL' : '/dev/null';
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@localhost',
        ...args,
      ],
      { cwd: root, encoding: 'utf8', env },
    ).trim();
  await mkdir(root);
  git('init', '-q', '-b', 'main');
  for (const dir of ['code', 'copy']) await mkdir(join(root, dir));
  const source = join(root, 'code/value.mjs');
  const caption = join(root, 'copy/title.txt');
  await writeFile(source, 'export const value = 1;\n');
  await writeFile(caption, '초안\n');
  git('add', '.');
  git('commit', '-qm', 'initial');
  if (dirty) {
    await writeFile(source, 'export const value = 2;\n');
    git('add', 'code/value.mjs');
    await writeFile(source, 'export const value = 3;\n');
    await writeFile(join(root, 'AGENTS.md'), '현재 작업 지침\n');
  }
  const index = () => readFile(join(root, '.git/index'));
  const initialIndex = await index();
  const head = git('rev-parse', 'HEAD');
  type Call = {
    stage: string;
    cwd: string;
    prompt: string;
    write?: boolean;
    role?: string;
    signal?: AbortSignal;
    before?: string;
  };
  const calls: Call[] = [];
  const open = (): Studio =>
    new Studio(join(temp, 'state.sqlite'), {
      codexStatus: async () => ({ connected: true }),
      claudeStatus: async () => ({ connected: false }),
      runCodex: async ({ cwd, prompt, write, signal }) => {
        const { stage, trees } = mission();
        const role = trees?.workers.find((w) => w.path === cwd)?.roleId;
        const call: Call = { stage, cwd, prompt, write, role, signal };
        calls.push(call);
        if (stage === 'planning') return { report: JSON.stringify({ ids }) };
        if (stage === 'assigning')
          return {
            report: JSON.stringify({
              jobs: ids.map((id) => ({ id, title: id, request: '담당 자료를 수정한다.' })),
            }),
          };
        if (stage === 'working') {
          assert.ok(role && write && cwd !== root);
          call.before = await readFile(join(cwd, 'code/value.mjs'), 'utf8');
          if (hold) {
            assert(signal);
            await new Promise((_, reject) =>
              signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
            );
          }
          if (role === 'developer') {
            await writeFile(
              join(cwd, violation ? 'copy/bad.txt' : 'code/value.mjs'),
              invalid ? 'export const = ;\n' : 'export const value = 4;\n',
            );
          } else await writeFile(join(cwd, 'copy/title.txt'), '변경안\n');
          return { report: '구현자 전용 의견' };
        }
        if (stage === 'auditing')
          return { report: JSON.stringify({ verdict, summary: '두 파일을 검토했습니다.' }) };
        return { report: '검토 결과' };
      },
    });
  let studio = open();
  const state = () => studio.snapshot();
  const mission = () => studio.missions[0];
  t.after(async () => {
    try {
      await studio.shutdown();
      const plan = mission()?.trees;
      if (plan) await cleanTrees(plan);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });
  await studio.refresh();
  const projectId = await studio.action({ action: 'register', path: root });
  const act = (action: string, fields: Fields = {}) =>
    dispatchFixture(studio, projectId, { action, ...fields });
  const writer = await act('role', { name: '문구 편집', description: '제목 검토', canWrite: true });
  const ids = ['developer', writer];
  await act('bind', { roleId: 'developer', path: 'code' });
  await act('bind', { roleId: writer, path: 'copy' });
  const id = await act('mission', {
    title: '첫 변경',
    request: '값과 제목을 수정해 주세요.',
    develop: true,
    limit: 2,
  });
  const wait = async (predicate: () => unknown) => {
    const deadline = Date.now() + 20000;
    while (!predicate()) {
      if (Date.now() > deadline || mission().status === 'failed')
        assert.fail(mission().error || mission().blocker || mission().stage);
      await pause(10);
    }
  };
  await wait(() =>
    hold
      ? calls.filter((c) => c.stage === 'working' && c.before).length === 2
      : mission().status === 'review',
  );
  const restart = async () => {
    await studio.shutdown();
    studio = open();
    await studio.refresh();
  };
  const decide = (approve: boolean, fields = {}) =>
    act(approve ? 'approveMerge' : 'discardTrees', {
      id,
      token: approve ? mission().approval : mission().cleanupKey,
      confirm: true,
      ...fields,
    });
  return {
    id,
    root,
    source,
    caption,
    calls,
    head,
    git,
    initialIndex,
    index,
    mission,
    state,
    act,
    decide,
    restart,
    wait,
  };
}

test('직원별 분리 작업과 독립 QA를 마친 뒤 재시작하고 명시적으로 승인해야만 병합한다', async (t) => {
  const { root, source, caption, calls, head, git, mission, state, act, decide, restart } =
    await fixture(t);
  const m = mission();
  assert(m.trees);
  assert.equal(m.release, 'ready', m.blocker);
  const visible = state().missions[0];
  assert(visible.trees && visible.changes);
  assert.equal(visible.approval, m.approval);
  assert.deepEqual(visible.changes.files, m.changes?.files);
  assert(!('nonce' in visible.trees || 'links' in visible.trees || 'baselineIndex' in visible.trees));
  assert(!('token' in visible.changes || 'index' in visible.changes));
  const workers = calls.filter((c) => c.stage === 'working');
  assert.equal(workers.length, 2);
  assert.equal(new Set(workers.map((c) => c.cwd)).size, 2);
  for (const worker of workers) {
    assert.equal(worker.cwd, m.trees.workers.find((r) => r.roleId === worker.role)?.path);
    assert.ok(worker.prompt.includes(worker.cwd));
    assert.notEqual(worker.cwd, root);
    assert.equal(worker.write, true);
  }
  assert.ok(m.quality?.passed && m.quality.checks.length >= 2 && m.audit?.passed);
  const qa = calls.find((c) => c.stage === 'auditing');
  assert(qa);
  assert.equal(qa.cwd, m.trees.candidate);
  assert.equal(qa.write, false);
  assert.doesNotMatch(qa.prompt, /구현자 전용 의견/);
  assert.equal(calls.filter((c) => c.write).length, 2);
  assert.equal(m.changes?.files.length, 2);
  assert.equal(await readFile(caption, 'utf8'), '초안\n');
  assert.equal(git('rev-parse', 'HEAD'), head);
  const count = calls.length;
  await restart();
  assert.equal(calls.length, count);
  assert.equal(mission().approval, m.approval);
  for (const action of ['accept', 'revise'])
    for (const id of [m.reportId, m.auditId, ...m.taskIds])
      await assert.rejects(act(action, { id, version: 1, feedback: '추가' }), InputError);
  await assert.rejects(decide(true, { token: 'stale' }), InputError);
  await assert.rejects(decide(true, { confirm: false }), InputError);
  assert.equal(git('rev-parse', 'HEAD'), head);
  await decide(true);
  assert.equal(mission().merged?.kind, 'fast-forward');
  assert.equal(mission().release, 'merged');
  assert.equal(state().tasks.find((x) => x.id === m.reportId)?.status, 'accepted');
  assert.equal(git('rev-parse', 'HEAD^'), head);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(await readFile(source, 'utf8'), 'export const value = 4;\n');
  assert.equal(await readFile(caption, 'utf8'), '변경안\n');
  assert.ok(!existsSync(m.trees.folder));
  await assert.rejects(decide(true, { token: m.approval }), InputError);
});

test('기존 미커밋 내용을 직원들이 보고 승인 후 패치로만 반영한다', async (t) => {
  const { initialIndex, index, mission, head, git, decide, calls, source } = await fixture(t, {
    dirty: true,
  });
  assert.equal(mission().release, 'ready', mission().blocker);
  assert.equal(mission().trees?.dirty, true);
  for (const worker of calls.filter((c) => c.stage === 'working'))
    assert.equal(worker.before, 'export const value = 3;\n');
  assert.deepEqual(await index(), initialIndex);
  await decide(true);
  assert.equal(mission().merged?.kind, 'patch');
  assert.equal(git('rev-parse', 'HEAD'), head);
  assert.deepEqual(await index(), initialIndex);
  assert.equal(git('show', ':code/value.mjs'), 'export const value = 2;');
  assert.equal(await readFile(source, 'utf8'), 'export const value = 4;\n');
});

for (const scenario of ['경계 위반', 'QA 거절', '구문 오류'])
  test(scenario + ' 시 승인하지 않고 별도 확인 후에만 폐기한다', async (t) => {
    const { mission, head, git, decide, calls } = await fixture(t, {
      violation: scenario === '경계 위반',
      verdict: scenario === 'QA 거절' ? 'block' : 'pass',
      invalid: scenario === '구문 오류',
    });
    const m = mission();
    assert(m.trees);
    assert.equal(m.release, 'blocked');
    assert.ok(m.blocker);
    if (scenario === '경계 위반') assert.ok(!calls.some((c) => c.stage === 'auditing'));
    if (scenario === 'QA 거절') assert.equal(m.audit?.passed, false);
    if (scenario === '구문 오류') assert.equal(m.quality?.passed, false);
    await assert.rejects(decide(true), InputError);
    await assert.rejects(decide(false, { token: 'fake' }), InputError);
    assert.ok(existsSync(m.trees.folder));
    await decide(false);
    assert.equal(mission().release, 'discarded');
    assert.ok(!existsSync(m.trees.folder));
    assert.equal(git('rev-parse', 'HEAD'), head);
    assert.equal(git('status', '--porcelain'), '');
  });

test('작업 중 중지하면 두 직원 모두 취소되고 워크트리만 폐기할 수 있다', async (t) => {
  const { act, id, state, mission, calls, decide, wait, git } = await fixture(t, { hold: true });
  await act('stopMission', { id });
  await wait(() => state().tasks.filter((t) => t.development && t.status === 'cancelled').length === 2);
  assert.equal(mission().status, 'cancelled');
  assert.ok(calls.filter((c) => c.write).every((c) => c.signal?.aborted));
  assert.ok(!calls.some((c) => c.stage === 'auditing'));
  await assert.rejects(decide(true), InputError);
  await decide(false);
  assert.equal(mission().cleaned, true);
  assert.equal(git('status', '--porcelain'), '');
});

test('QA 이후 통합본이 바뀌면 승인 토큰이 맞아도 원본을 유지하고 다시 반영하지 않는다', async (t) => {
  const { mission, source, git, head, decide } = await fixture(t);
  const m = mission();
  assert(m.trees);
  assert.equal(m.release, 'ready', m.blocker);
  const originalToken = m.approval;
  const modified = join(m.trees.candidate, 'code/value.mjs');
  await writeFile(modified, 'export const value = 5;\n');
  await assert.rejects(decide(true), InputError);
  assert.equal(mission().release, 'blocked');
  assert.equal(await readFile(source, 'utf8'), 'export const value = 1;\n');
  await writeFile(modified, 'export const value = 4;\n');
  await assert.rejects(decide(true, { token: originalToken }), InputError);
  assert.equal(git('rev-parse', 'HEAD'), head);
  await decide(false);
  assert.equal(mission().cleaned, true);
});
