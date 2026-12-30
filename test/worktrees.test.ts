import type { WorktreePlan } from '@studio/workspace';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, mkdir, rm, realpath, symlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  prepareTrees,
  combineTrees,
  verifyTrees,
  mergeTrees,
  cleanTrees,
} from '../packages/workspace/worktrees.ts';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k))),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    },
  }).trim();
const read = (dir: string, path: string) => readFile(join(dir, path), 'utf8');
const set = (dir: string, path: string, text: string | Buffer) => writeFile(join(dir, path), text);
const allow = (id: string, path: string) => path.startsWith(id + '/');
async function fixture(t: test.TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ai-studio-git-test-')));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'user.email', 'test@localhost');
  for (const dir of ['art', 'dev']) {
    await mkdir(join(root, dir));
    await set(root, dir + '/file.txt', 'base\n');
  }
  await set(root, '.gitignore', 'cache/\n');
  await set(root, '.env', 'private');
  git(root, 'add', '.');
  git(root, 'commit', '-qm', 'initial');
  let plan: WorktreePlan | undefined;
  t.after(async () => {
    try {
      if (plan) await cleanTrees(plan);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  const start = async (ids = ['art', 'dev']) => {
    plan = JSON.parse(JSON.stringify(await prepareTrees(root, 'mission', ids))) as WorktreePlan;
    return plan;
  };
  return { root, start };
}

test('기존 스테이지, 미커밋 수정·삭제, 한글 미추적 파일을 복사하고 승인된 패치만 반영한다', async (t) => {
  const { root, start } = await fixture(t);
  await set(root, 'dev/file.txt', 'staged\n');
  git(root, 'add', 'dev/file.txt');
  await set(root, 'dev/file.txt', 'local\n');
  await rm(join(root, 'art/file.txt'));
  await set(root, 'art/그림 파일.txt', 'local art\n');
  await set(root, 'AGENTS.md', 'instructions\n');
  await set(root, 'secret.json', 'private');
  const index = await readFile(join(root, '.git/index'));
  const head = git(root, 'rev-parse', 'HEAD');
  const plan = await start();
  assert.equal(plan.dirty, true);
  const [art, dev] = plan.workers.map((w) => w.path);
  for (const path of [art, dev, plan.candidate]) {
    assert.equal(await read(path, 'dev/file.txt'), 'local\n');
    assert.equal(await read(path, 'art/그림 파일.txt'), 'local art\n');
    assert.equal(await read(path, 'AGENTS.md'), 'instructions\n');
    for (const file of ['art/file.txt', '.env', 'secret.json'])
      assert.ok(!existsSync(join(path, file)));
  }
  await set(dev, 'dev/file.txt', 'approved\n');
  await set(art, 'art/그림 파일.txt', 'approved art\n');
  await set(art, 'art/new.txt', 'new\n');
  const result = await combineTrees(plan, allow);
  assert.equal(result.files.length, 3);
  assert.deepEqual(
    git(plan.candidate, '-c', 'core.quotePath=false', 'diff', '--name-only').split('\n').sort(),
    ['art/new.txt', 'art/그림 파일.txt', 'dev/file.txt'].sort(),
  );
  assert.match(result.diff, /approved art/);
  await verifyTrees(plan, result);
  assert.deepEqual(await readFile(join(root, '.git/index')), index);
  assert.equal(await read(root, 'dev/file.txt'), 'local\n');
  assert.equal((await mergeTrees(plan, result)).kind, 'patch');
  assert.deepEqual(await readFile(join(root, '.git/index')), index);
  assert.equal(git(root, 'rev-parse', 'HEAD'), head);
  assert.equal(await read(root, 'dev/file.txt'), 'approved\n');
  assert.equal(await read(root, 'art/그림 파일.txt'), 'approved art\n');
  assert.equal(await read(root, 'art/new.txt'), 'new\n');
  assert.equal(await read(root, '.env'), 'private');
});

test('깨끗한 저장소는 승인 후에만 fast-forward하고 보호된 파일과 기존 훅을 유지한다', async (t) => {
  const { root, start } = await fixture(t);
  const hook = join(root, '.git/hooks/post-checkout');
  await writeFile(hook, '#!/bin/sh\ntouch hook-ran\n', { mode: 0o755 });
  const plan = await start(['art']);
  assert.equal(plan.dirty, false);
  const worker = plan.workers[0].path;
  await rm(join(worker, 'art/file.txt'));
  await set(worker, 'art/new.bin', Buffer.from([0, 1, 2, 3]));
  const result = await combineTrees(plan, allow);
  assert.equal(git(root, 'status', '--porcelain'), '');
  assert.equal(git(root, 'rev-parse', 'HEAD'), plan.base);
  const merged = await mergeTrees(plan, result);
  assert.equal(merged.kind, 'fast-forward');
  assert.equal(git(root, 'rev-parse', 'HEAD'), merged.commit);
  assert.equal(git(root, 'rev-parse', 'HEAD^'), plan.base);
  assert.equal(git(root, 'status', '--porcelain'), '');
  assert.equal(await read(root, '.env'), 'private');
  assert.ok(!existsSync(join(root, 'art/file.txt')));
  assert.deepEqual(await readFile(join(root, 'art/new.bin')), Buffer.from([0, 1, 2, 3]));
  await cleanTrees(plan);
  await cleanTrees(plan);
  assert.ok(!existsSync(plan.folder));
});

test('빈 변경, 권한 밖 수정, 직원 간 충돌과 링크를 거부한다', async (t) => {
  const { root, start } = await fixture(t);
  const plan = await start();
  const [art, dev] = plan.workers.map((w) => w.path);
  await assert.rejects(combineTrees(plan, allow), /변경이 없습니다/);
  await set(art, 'dev/file.txt', 'bad');
  await assert.rejects(combineTrees(plan, allow), /경계/);
  await set(dev, 'dev/file.txt', 'conflict');
  await assert.rejects(
    combineTrees(plan, () => true),
    /같은 파일/,
  );
  await symlink(join(root, 'art/file.txt'), join(art, 'art/link'));
  await assert.rejects(
    combineTrees(plan, () => true),
    /링크/,
  );
  assert.equal(await read(root, 'dev/file.txt'), 'base\n');
});

test('통합 후보와 승인 정보, 원본 인덱스가 바뀌면 적용을 거부한다', async (t) => {
  const { root, start } = await fixture(t);
  await set(root, 'dev/file.txt', 'unstaged\n');
  const plan = await start(['art']);
  await set(plan.workers[0].path, 'art/file.txt', 'approved\n');
  const result = await combineTrees(plan, allow);
  await assert.rejects(mergeTrees(plan, { ...result, diff: 'forged' }), /승인/);
  await set(plan.candidate, 'art/file.txt', 'tampered\n');
  await assert.rejects(verifyTrees(plan, result), /후보/);
  await set(plan.candidate, 'art/file.txt', 'approved\n');
  git(root, 'add', 'dev/file.txt');
  await assert.rejects(mergeTrees(plan, result), /원본/);
  await assert.rejects(cleanTrees({ ...plan, candidate: root }), /등록/);
  assert.equal(await read(root, 'art/file.txt'), 'base\n');
});

test('임시 워크트리 HEAD, 원본 브랜치와 미추적 파일 변경을 구별해 차단한다', async (t) => {
  const { root, start } = await fixture(t);
  await set(root, 'extra.txt', 'old');
  const plan = await start(['dev']);
  const worker = plan.workers[0].path;
  git(worker, 'switch', '-q', '-c', 'wrong-branch');
  await assert.rejects(combineTrees(plan, allow), /HEAD/);
  git(worker, 'switch', '-q', '--detach', plan.base);
  await set(worker, 'dev/file.txt', 'requested\n');
  const result = await combineTrees(plan, allow);
  await set(root, 'extra.txt', 'new');
  await assert.rejects(mergeTrees(plan, result), /원본/);
  await set(root, 'extra.txt', 'old');
  git(root, 'switch', '-q', '-c', 'other');
  await assert.rejects(mergeTrees(plan, result), /원본/);
  assert.equal(await read(root, 'dev/file.txt'), 'base\n');
});

test('외부 필터, 위험한 직군 ID, 취소된 요청을 생성 전 거절한다', async (t) => {
  const { root, start } = await fixture(t);
  await assert.rejects(start(['../untrusted']), /직원/);
  await assert.rejects(prepareTrees(root, 'cancel', ['dev'], AbortSignal.abort()), {
    name: 'AbortError',
  });
  git(root, 'config', 'filter.external.clean', 'disabled');
  await assert.rejects(start(['dev']), /필터/);
  assert.equal(git(root, 'worktree', 'list', '--porcelain').split('worktree ').length, 2);
});

test('생성 중 취소하면 등록한 작업공간만 정리한다', async (t) => {
  const { root } = await fixture(t);
  const controller = new AbortController();
  const cancel = setInterval(() => {
    if (existsSync(join(root, '.git/worktrees/worker-0/gitdir'))) controller.abort();
  }, 2);
  try {
    await assert.rejects(prepareTrees(root, 'cancel', ['art', 'dev'], controller.signal), {
      name: 'AbortError',
    });
  } finally {
    clearInterval(cancel);
  }
  assert.equal(git(root, 'worktree', 'list', '--porcelain').split('worktree ').length, 2);
  assert.equal(git(root, 'status', '--porcelain'), '');
});
