import type { TestContext } from 'node:test';
import { dispatchFixture, type Fields } from './fixture.ts';
import type { AgentRequest } from '@studio/agents';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Studio } from '@studio/engine';
import { waitUntil } from './wait.ts';

async function workspace(t: TestContext, close: () => Promise<void> | undefined) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-desks-')));
  const old = process.env.CODEX_HOME;
  process.env.CODEX_HOME = join(dir, 'codex');
  t.after(async () => {
    try {
      await close();
    } finally {
      if (old === undefined) delete process.env.CODEX_HOME;
      else process.env.CODEX_HOME = old;
      await rm(dir, { recursive: true, force: true });
    }
  });
  const base = join(dir, 'project');
  await mkdir(base);
  await writeFile(join(base, '초안.md'), '프로젝트 원본');
  return { base, db: join(dir, 'studio.sqlite') };
}

test('직원 폴더의 사본에서 제출하고 수신자와 디렉터가 동의한 파일만 상대 폴더로 전달합니다', async (t) => {
  let studio: Studio;
  const { base, db } = await workspace(t, () => studio?.shutdown());
  const calls: Pick<AgentRequest, 'cwd' | 'prompt' | 'write'>[] = [];
  const spec = '관찰과 제안을 두 단락으로 나눠 주세요.';
  const deps = {
    codexStatus: async () => ({ connected: true, auth: 'fixture' }),
    async runCodex({ cwd, prompt, write }: AgentRequest) {
      calls.push({ cwd, prompt, write });
      if (!write) return { report: '{"verdict":"accept","reason":"편집용 사본을 확인했습니다."}' };
      assert.deepEqual(await readdir(cwd), ['메모.txt']);
      await writeFile(join(cwd, '초안.md'), '제출한 문안');
      await writeFile(join(cwd, '추가.txt'), '자동 포함');
      return {
        threadId: 'fixture-run',
        usage: { input_tokens: 20, output_tokens: 8 },
        report: [
          '## 작성 완료',
          '```studio-report',
          JSON.stringify({
            items: [
              { type: 'file', title: '문안', path: '초안.md' },
              { type: 'link', url: 'http://localhost:5173/' },
            ],
          }),
          '```',
        ].join('\n'),
      };
    },
  };
  studio = new Studio(db, deps);
  const projectId = await studio.action({ action: 'register', path: base });
  const send = (d: Fields) => dispatchFixture(studio, projectId, d);
  await studio.refresh();
  const roleId = await send({
    action: 'role',
    name: '편집 담당',
    description: '원고 편집',
    canWrite: true,
  });
  const folders = studio.snapshot().projects[0].roles.map((r) => r.folder.root);
  assert.equal(new Set(folders).size, folders.length);
  for (const folder of folders) assert.deepEqual(await readdir(folder), []);
  await assert.rejects(
    studio.action({ action: 'register', path: folders[folders.length - 1] }),
    /겹치/,
  );
  await send({ action: 'reportSpec', roleId: 'developer', spec });
  const p = studio.project(projectId);
  const author = studio.desk(
    p,
    p.roles.find((r) => r.id === 'developer'),
  ).root;
  const reviewer = studio.desk(
    p,
    p.custom.find((r) => r.id === roleId),
  ).root;
  assert.notEqual(author, reviewer);
  await writeFile(join(author, '메모.txt'), '개인 자료');
  const complete = async (id: string) => {
    await studio.runners.get(id)?.done;
    const task = studio.snapshot().tasks.find((task) => task.id === id);
    assert(task);
    assert.equal(task.status, 'review', task.runs[0].error);
    return task;
  };
  const id = await send({
    action: 'task',
    title: '초안 편집',
    request: '문안을 작성해 주세요.',
    roleId: 'developer',
    desk: true,
    write: true,
    scope: '',
  });
  const task = await complete(id);
  const report = structuredClone(task.runs[0]);
  assert.equal(calls[0].write, true);
  assert(calls[0].prompt.includes(spec));
  assert.notEqual(calls[0].cwd, author);
  assert(!existsSync(calls[0].cwd));
  assert.equal(await readFile(join(author, '초안.md'), 'utf8'), '제출한 문안');
  assert.equal(await readFile(join(base, '초안.md'), 'utf8'), '프로젝트 원본');
  assert(report.report && report.items);
  assert.match(report.report, /작성 완료/);
  assert(!report.report.includes('studio-report'));
  assert.deepEqual(
    report.items.map((i) => i.path || i.url),
    ['초안.md', 'http://localhost:5173/', '추가.txt'],
  );
  assert.equal(studio.reports.get(id, 1, 2)?.text, '자동 포함');
  await writeFile(join(author, '초안.md'), '제출 후 수정');
  const filename = '받은 문안.md';
  const reviewId = await send({ action: 'handoff', id, roleId, version: 1, index: 0, filename });
  const review = await complete(reviewId);
  assert.equal(review.handoff?.status, 'agreed');
  assert(!('identity' in review.handoff));
  assert(!('workPath' in review));
  assert(!('reportSpecs' in studio.snapshot().projects[0]));
  assert.equal(calls[1].write, false);
  assert.equal(calls[1].cwd, reviewer);
  assert(calls[1].prompt.includes('제출한 문안'));
  assert(!calls[1].prompt.includes(spec));
  assert.deepEqual(await readdir(reviewer), []);
  await send({ action: 'mergeFile', id: reviewId });
  assert.equal(await readFile(join(reviewer, filename), 'utf8'), '제출한 문안');
  assert.equal(await readFile(join(author, '초안.md'), 'utf8'), '제출 후 수정');
  assert.equal(await readFile(join(base, '초안.md'), 'utf8'), '프로젝트 원본');
  assert.deepEqual(await readdir(base), ['초안.md']);
  await studio.shutdown();
  studio = new Studio(db, deps);
  const snapshot = studio.snapshot();
  assert.equal(snapshot.projects[0].roles.find((r) => r.id === 'developer')?.reportSpec, spec);
  assert.equal(snapshot.tasks.find((t) => t.id === reviewId)?.handoff?.status, 'merged');
  assert.deepEqual(snapshot.tasks.find((t) => t.id === id)?.runs[0], report);
  assert.equal(studio.reports.get(id, 1, 0)?.text, '제출한 문안');
  assert.equal(calls.length, 2);
});

test('총괄 지시로 두 직원이 개인 폴더에서 동시에 작성하고 첨부 근거를 종합합니다', async (t) => {
  const gate = Promise.withResolvers<void>();
  let studio: Studio,
    summary = '';
  const { base, db } = await workspace(t, () => {
    gate.resolve();
    return studio?.shutdown();
  });
  const replies: string[] = [],
    working: string[] = [];
  studio = new Studio(db, {
    codexStatus: async () => ({ connected: true }),
    async runCodex({ cwd, prompt, write }: AgentRequest) {
      if (!write) {
        if (replies.length) return { report: replies.shift()! };
        summary = prompt;
        return { report: '두 자료 확인' };
      }
      const tag = prompt.includes('조작 흐름') ? '조작' : '편집';
      await writeFile(join(cwd, '초안.md'), tag, { flag: 'wx' });
      working.push(cwd);
      await gate.promise;
      return { report: tag + ' 근거 제출' };
    },
  });
  const projectId = await studio.action({ action: 'register', path: base });
  await studio.refresh();
  const editor = await studio.action({
    action: 'role',
    projectId,
    name: '편집',
    description: '교정',
    canWrite: true,
  });
  const ids = ['developer', editor];
  replies.push(
    JSON.stringify({ ids }),
    '의견 A',
    '의견 B',
    '토론 B',
    '토론 A',
    JSON.stringify({
      jobs: [
        { id: 'developer', title: '개발', request: '조작 흐름 작성' },
        { id: editor, title: '교정', request: '소개 문안 작성' },
      ],
    }),
  );
  await studio.action({
    action: 'mission',
    projectId,
    staffFolders: true,
    title: '안내 작성',
    request: '각자 초안을 제출하세요.',
    limit: 2,
  });
  const state = () => studio.snapshot();
  await waitUntil(() => working.length === 2, '두 편집 업무가 동시에 실행되지 않았습니다.');
  assert.equal(new Set(working).size, 2);
  assert(!working.includes(base));
  assert.equal(state().tasks.filter((t) => t.desk && t.status === 'running').length, 2);
  assert.equal(summary, '');
  gate.resolve();
  await waitUntil(() => state().missions[0].status === 'review', '종합보고가 도착하지 않았습니다.');
  const { projects, tasks, missions } = state();
  assert.equal(missions[0].partial, 0);
  assert.equal(tasks.find((task) => task.summary)?.runs[0].report, '두 자료 확인');
  for (const id of ids) {
    const tag = id === 'developer' ? '조작' : '편집';
    const desk = projects[0].roles.find((r) => r.id === id)?.folder.root;
    assert(desk);
    const task = tasks.find((task) => task.roleId === id);
    assert(task);
    assert.equal(task.status, 'submitted');
    assert.equal(task.runs[0].items?.[0]?.path, '초안.md');
    assert.equal(studio.reports.get(task.id, 1, 0)?.text, tag);
    assert.equal(await readFile(join(desk, '초안.md'), 'utf8'), tag);
    assert(summary.includes(tag + ' 근거 제출'));
  }
  assert.equal(summary.match(/"자료":"초안\.md"/g)?.length, 2);
  assert.deepEqual(await readdir(base), ['초안.md']);
  assert.equal(await readFile(join(base, '초안.md'), 'utf8'), '프로젝트 원본');
});
