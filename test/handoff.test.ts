import type { AgentRole, EngineProject, EngineTask } from '@studio/engine';
import type { HandoffPort } from '../packages/engine/handoff.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  existsSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ReportStore } from '../packages/engine/report-store.ts';
import { handoff, recordDecision } from '../packages/engine/handoff.ts';
import { Manuscripts, writerIdentity } from '../packages/engine/manuscripts.ts';

async function fixture(t: test.TestContext, writer = false) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'studio-handoff-')));
  const db = new DatabaseSync(':memory:');
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const path = join(dir, 'project');
  const dest = join(writer ? path : dir, '원고');
  mkdirSync(path);
  mkdirSync(dest);
  const provider = 'codex';
  const author: AgentRole = {
    description: '',
    instructions: '',
    id: 'a',
    name: '작성자',
    canWrite: true,
    provider,
  };
  const receiver: AgentRole = {
    description: '',
    instructions: '',
    id: 'b',
    name: '편집자',
    canWrite: true,
    provider,
  };
  const created = new Date().toISOString();
  const p: EngineProject = {
    name: '문서',
    created,
    floors: [],
    guard: '',
    game: false,
    git: false,
    areas: [],
    unityRoot: '',
    id: 'p',
    path,
    roles: [author, receiver],
    custom: [],
    bindings: [],
  };
  if (writer)
    Object.assign(p, {
      writerSourceId: 'other',
      writerIdentity: writerIdentity(path),
      bindings: [{ id: 'b', path: '원고' }],
    });
  const reports = new ReportStore(db);
  const src = join(path, 'source.md');
  writeFileSync(src, '받아야 할 원본');
  const { items } = await reports.capture({
    taskId: 'source',
    version: 1,
    root: path,
    text: '제출',
    files: ['source.md'],
  });
  writeFileSync(src, '제출 뒤 변경본');
  const source: EngineTask = {
    created,
    updated: created,
    scope: '',
    id: 'source',
    projectId: p.id,
    title: '장면',
    roleId: author.id,
    roleName: author.name,
    status: 'review',
    number: 1,
    request: '장면 작성',
    runs: [
      {
        created,
        events: [],
        feedback: '',
        write: false,
        version: 1,
        status: 'review',
        items,
        role: author,
        report: '제출',
      },
    ],
  };
  const studio: HandoffPort & { manuscripts: Manuscripts } = {
    reports,
    manuscripts: new Manuscripts(db),
    tasks: [source],
    missions: [],
    hasRelatedWrite: () => false,
    desk: () => ({ root: dest, scope: writer ? '원고' : '' }),
    submit(project, roleId, title, request, extra, write) {
      assert.equal(write, false);
      assert(request.includes('받아야 할 원본') && request.includes('작성자'));
      const review: EngineTask = {
        created,
        updated: created,
        number: 2,
        roleName: receiver.name,
        scope: '',
        id: 'check',
        projectId: project.id,
        roleId,
        title,
        request,
        ...extra,
        runs: [
          { write, version: 1, created, events: [], feedback: '', role: receiver, status: 'running' },
        ],
        status: 'running',
      };
      this.tasks.push(review);
      return review.id;
    },
    save(kind, task) {
      assert.equal(kind, 'task');
      assert.equal(task.id, 'check');
    },
  };
  const request = (extra = {}) =>
    handoff(studio, p, {
      projectId: p.id,
      action: 'handoff',
      id: 'source',
      version: 1,
      index: 0,
      filename: '검토.md',
      roleId: 'b',
      ...extra,
    });
  const decide = (report = '{"verdict":"accept","reason":"내용 확인"}') => {
    const review = studio.tasks.at(-1);
    assert(review?.handoff);
    const run = review.runs[0];
    run.report = report;
    recordDecision(review, run);
    review.status = run.status = 'review';
    return { ...review, handoff: review.handoff };
  };
  const merge = () => {
    const input = {
      projectId: p.id,
      action: 'mergeFile',
      id: 'check',
      filename: '무시.md',
      roleId: 'a',
    } as const;
    return handoff(studio, p, input);
  };
  return { p, db, studio, source, dest, target: join(dest, '검토.md'), request, decide, merge };
}

test('검토와 디렉터 승인 후에만 제출 당시의 사본을 새 파일로 반영합니다', async (t) => {
  const { request, decide, merge, source, target } = await fixture(t);
  const initial = structuredClone(source);
  assert.equal(request(), 'check');
  assert.throws(merge);
  const review = decide();
  assert.equal(review.handoff.status, 'agreed');
  assert.equal(review.handoff.reason, '내용 확인');
  assert(!existsSync(target));
  assert.equal(merge(), 'check');
  assert.equal(readFileSync(target, 'utf8'), '받아야 할 원본');
  assert.equal(review.handoff.status, 'merged');
  assert.throws(merge);
  assert.deepEqual(source, initial);
});

test('담당자와 프로젝트 경계, 파일 이름, 미승인 개발 결과물을 확인합니다', async (t) => {
  const { request, source } = await fixture(t);
  for (const filename of [
    '../위험.md',
    '폴더/이름.md',
    'C:\\이름.md',
    '.숨김.md',
    'a.exe',
    'a.js',
    'AGENTS.md',
  ])
    assert.throws(() => request({ filename }));
  for (const fields of [
    { roleId: 'a' },
    { index: -1 },
    { index: 1 },
    { version: 2 },
    { roleId: 'unknown' },
  ])
    assert.throws(() => request(fields));
  for (const key of ['control', 'audit', 'development'] as const) {
    source[key] = true;
    assert.throws(() => request());
    delete source[key];
  }
  source.projectId = 'other';
  assert.throws(() => request());
});

test('다시 배정된 폴더, 바뀐 스냅샷, 진행 중인 작업, 기존 파일을 거부합니다', async (t) => {
  const { studio, request, decide, merge, dest, target } = await fixture(t);
  request();
  decide();
  studio.hasRelatedWrite = () => true;
  assert.throws(merge);
  studio.hasRelatedWrite = () => false;
  const reports = studio.reports;
  studio.reports = { raw: () => Buffer.alloc(Buffer.byteLength('받아야 할 원본'), 65) };
  assert.throws(merge);
  studio.reports = reports;
  writeFileSync(target, '기존 원고');
  assert.throws(merge);
  assert.equal(readFileSync(target, 'utf8'), '기존 원고');
  renameSync(dest, dest + '이전');
  mkdirSync(dest);
  assert.throws(merge);
  assert(!existsSync(target));
});

test('거절 또는 불완전한 응답으로는 반영되지 않습니다', async (t) => {
  for (const response of ['{"verdict":"reject","reason":"자료 부족"}', '네', '{"verdict":"accept"}']) {
    const { request, decide, merge, target } = await fixture(t);
    request();
    assert.equal(decide(response).handoff.status, 'rejected');
    assert.throws(merge);
    assert(!existsSync(target));
  }
});

test('동의 이후에도 디렉터가 거절할 수 있습니다', async (t) => {
  const { studio, p, request, decide, merge, target } = await fixture(t);
  request();
  const review = decide();
  handoff(studio, p, { projectId: p.id, action: 'declineFile', id: 'check' });
  assert.equal(review.handoff.status, 'declined');
  assert.throws(merge);
  assert(!existsSync(target));
});

test('작가실에서는 원본 작성 직원과 버전을 창작 기록에 남깁니다', async (t) => {
  const { p, studio, request, decide, merge, target } = await fixture(t, true);
  request();
  decide();
  assert(p.bindings);
  p.bindings[0].id = 'a';
  assert.throws(merge);
  p.bindings[0].id = 'b';
  merge();
  assert.equal(readFileSync(target, 'utf8'), '받아야 할 원본');
  const row = studio.manuscripts.previous(p, '원고/검토.md', 1);
  assert.equal(row.roleId, 'a');
  assert.equal(row.runVersion, 1);
  assert.equal(row.kind, 'ai');
  assert.equal(row.taskId, 'source');
});
