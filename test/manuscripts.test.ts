import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  realpath,
  readFile,
  writeFile,
  rm,
  rename,
  link,
  symlink,
  stat,
} from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Span, ManuscriptArchive, ManuscriptList, RevisionView } from '@studio/contracts';
import { InputError, Studio, type EngineDeps, type ManuscriptInput } from '@studio/engine';

const title = '원고/제1장.md';
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

async function room(
  t: TestContext,
  runCodex: NonNullable<EngineDeps['runCodex']> = async () => {
    throw Error('모델 호출 금지');
  },
) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'manuscript-test-')));
  const game = join(base, 'game');
  await mkdir(game);
  const open = () =>
    new Studio(join(base, 'studio.sqlite'), {
      codexStatus: async () => ({ connected: true }),
      runCodex,
    });
  let s = open();
  t.after(async () => {
    await s.shutdown();
    await rm(base, { recursive: true, force: true });
  });
  const source = await s.register({ path: game });
  const id = await s.createWritersRoom(source);
  const root = s.project(id).path;
  type Fields = Partial<Omit<ManuscriptInput, 'op'>>;
  type Op = ManuscriptInput['op'];
  function call(op: 'list', fields?: Fields): ManuscriptList;
  function call(op: 'export', fields?: Fields): ManuscriptArchive;
  function call(op: Exclude<Op, 'list' | 'export'>, fields?: Fields): RevisionView;
  function call(op: Op, fields: Fields = {}) {
    return s.manuscript({ op, projectId: id, path: title, ...fields });
  }
  const task = (extra: { scope?: string } = {}) =>
    s.action({
      action: 'task',
      projectId: id,
      roleId: 'novelist',
      title: '첫 장면',
      request: '첫 술을 뜨는 장면',
      write: true,
      scope: '원고',
      ...extra,
    });
  const drain = async () => {
    while (s.runners.size) await Promise.all([...s.runners.values()].map((runner) => runner.done));
  };
  const reopen = async () => {
    await s.shutdown();
    s = open();
    return s;
  };
  return { s, game, root, source, id, call, task, drain, reopen };
}

test('원문 바이트와 출처를 유지하고 본문·구간·시점별 이력을 SQLite에 별도로 저장한다', async (t) => {
  const { s, root, call, reopen } = await room(t);
  const text = '\ufeff푸른빛🍚\r\n이른 아침\r\n';
  const source = {
    path: 'story/01.md',
    commit: '123abc',
    sourceHash: hash(text),
    note: '원저자 확인 중',
  };
  const rev1 = call('import', { text, source, note: '이관', kind: 'human' });
  assert.equal(rev1.version, 1);
  assert.equal(rev1.kind, 'unknown');
  assert.deepEqual(rev1.spans, [{ start: 0, end: text.length, kind: 'unknown' }]);
  assert.deepEqual(rev1.source, source);
  assert.equal(await readFile(join(root, title), 'utf8'), text);
  assert.throws(() => call('import', { text: '다른 글', source }), InputError);
  const rev2 = call('save', {
    version: 1,
    kind: 'human',
    text: text + '보리밥',
    author: '한별',
    note: '마지막 문장 수정',
  });
  assert.deepEqual(rev2.spans, [
    ...rev1.spans,
    { start: text.length, end: text.length + 3, kind: 'human' },
  ]);
  assert.equal(rev2.hash, hash(rev2.text));
  assert.equal(rev2.history[0].author, '한별');
  assert.equal(rev2.history[0].note, '마지막 문장 수정');
  assert.deepEqual(
    rev2.history.map((v) => v.version),
    [2, 1],
  );
  assert.equal(call('read', { version: 1 }).text, text);
  assert.equal(call('read', { version: 1 }).history[0].version, 2);
  assert.throws(() => call('save', { version: 1, kind: 'human', text: '다른 글' }), InputError);
  assert.throws(() => call('read', { version: 7 }), InputError);
  assert.doesNotMatch(JSON.stringify(s.snapshot()), /푸른빛|마지막 문장 수정/);
  await reopen();
  assert.deepEqual(call('read'), rev2);
  const restored = call('restore', { version: 2, restoreVersion: 1 });
  assert.equal(restored.version, 3);
  assert.equal(restored.restoreVersion, 1);
  assert.deepEqual(restored.spans, rev1.spans);
  assert.equal(await readFile(join(root, title), 'utf8'), text);
  const { versions } = call('export');
  assert.deepEqual(
    versions.map((r) => r.version),
    [1, 2, 3],
  );
  assert.deepEqual(
    versions.map((r) => r.hash),
    [rev1.hash, rev2.hash, rev1.hash],
  );
  assert.deepEqual(versions[0].source, source);
});

test('직접 입력과 붙여넣기의 구간을 검증하고 작성자 확인은 근거와 함께 새 기록으로만 남긴다', async (t) => {
  const { call, root } = await room(t);
  const text = '🍚 가가';
  const create = (spans: Span[]) => call('save', { version: 0, text, kind: 'human', spans });
  for (const spans of [
    [],
    null,
    [{ start: 1, end: 5, kind: 'human' }],
    [
      { start: 0, end: 1, kind: 'human' },
      { start: 1, end: 5, kind: 'ai' },
    ],
    [{ start: 0, end: 5, kind: 'robot' }],
    [
      { start: 0, end: 5, kind: 'ai' },
      { start: 4, end: 5, kind: 'human' },
    ],
    [{ start: 0, end: 4, kind: 'unknown' }],
  ])
    // Deliberately bypass the IPC contract for malformed input at the engine boundary.
    assert.throws(() => create(spans as Span[]), InputError);
  const spans: Span[] = [
    { start: 0, end: 3, kind: 'unknown' },
    { start: 3, end: 4, kind: 'ai' },
    { start: 4, end: 5, kind: 'human' },
  ];
  const rev1 = create(spans);
  assert.deepEqual(rev1.spans, spans);
  assert.throws(
    () =>
      call('save', { version: 1, text, kind: 'human', spans: [{ start: 0, end: 5, kind: 'human' }] }),
    InputError,
  );
  const file = join(root, title);
  const before = await stat(file);
  const mark = (fields: Partial<ManuscriptInput> = {}) =>
    call('attribute', {
      version: 1,
      start: 0,
      end: 2,
      kind: 'human',
      author: '최초 작성자',
      note: '초고 확인',
      ...fields,
    });
  for (const input of [
    { note: '' },
    { version: 0 },
    { end: 1 },
    { end: 6 },
    { start: 2 },
    { kind: 'robot' },
  ])
    assert.throws(() => mark(input as Partial<ManuscriptInput>), InputError);
  const rev2 = mark();
  assert.deepEqual(rev2.attribution, { start: 0, end: 2, kind: 'human' });
  assert.deepEqual(rev2.spans, [
    { start: 0, end: 2, kind: 'human' },
    { start: 2, end: 3, kind: 'unknown' },
    ...spans.slice(1),
  ]);
  assert.equal(rev2.hash, rev1.hash);
  assert.deepEqual(call('read', { version: 1 }).spans, spans);
  assert.equal((await stat(file)).mtimeMs, before.mtimeMs);
  assert.equal(call('save', { version: 2, text, kind: 'human' }).version, 2);
});

test('외부 변경을 감지하면 기존 분류를 보존하고 새 문장만 미확인으로 저장해 덮어쓰기를 막는다', async (t) => {
  const { call, root } = await room(t);
  const path = '설정/인물/김나비.txt';
  await mkdir(join(root, '설정', '인물'));
  call('save', { path, version: 0, text: '김나비', kind: 'human' });
  await writeFile(join(root, path), '김나비의 정체');
  assert.throws(() => call('save', { path, version: 1, text: '손실', kind: 'ai' }), /최신 버전/);
  const rev = call('read', { path });
  assert.equal(rev.version, 2);
  assert.equal(rev.kind, 'unknown');
  assert.equal(rev.external, true);
  assert.deepEqual(rev.spans, [
    { start: 0, end: 3, kind: 'human' },
    { start: 3, end: 7, kind: 'unknown' },
  ]);
  assert.equal(await readFile(join(root, path), 'utf8'), '김나비의 정체');
  const list = call('list').files;
  assert.deepEqual(
    list.map((f) => f.path),
    [path],
  );
  assert.equal(list[0].version, 2);
  await rm(join(root, path));
  assert.throws(() => call('save', { path, version: 2, text: '덮어쓰기', kind: 'ai' }), InputError);
  assert.ok(!existsSync(join(root, path)));
});

test('프로젝트별로 같은 경로를 구분하고 경로 이탈·링크·비정상 텍스트·크기 초과를 차단한다', async (t) => {
  const { call, s, game, source, root, id } = await room(t);
  const sub = join(game, '등록');
  await mkdir(sub);
  const other = await s.createWritersRoom(await s.register({ path: sub }));
  assert.throws(() => call('list', { projectId: source }), InputError);
  call('save', { version: 0, text: 'A', kind: 'human' });
  call('save', { projectId: other, version: 0, text: 'B', kind: 'ai' });
  assert.equal(call('read', { projectId: id }).text, 'A');
  assert.equal(call('read', { projectId: other }).text, 'B');
  if (existsSync(join(root, '원고/제1장.MD')))
    assert.throws(() => call('read', { path: '원고/제1장.MD' }), InputError);
  await writeFile(join(game, '보호.md'), '게임 자료');
  await link(join(game, '보호.md'), join(root, '원고', '링크.md'));
  await symlink(game, join(root, '원고', '바깥'), process.platform === 'win32' ? 'junction' : 'dir');
  for (const path of [
    '원고/링크.md',
    '원고/바깥/보호.md',
    '../game/보호.md',
    '원고/../비밀.md',
    '원고/.git/파일.md',
    '원고/..\\비밀.txt',
    'AGENTS.md',
    '설정/파일.exe',
    '원고/secret.md',
    '원고/a.txt\0.md',
    '원고//a.txt',
  ])
    assert.throws(
      () => call('save', { path, version: 0, text: '게임 자료 변경', kind: 'human' }),
      InputError,
    );
  assert.equal(await readFile(join(game, '보호.md'), 'utf8'), '게임 자료');
  assert.deepEqual(
    call('list').files.map((f) => f.path),
    [title],
  );
  for (const text of ['한'.repeat(700000), '\ud800', 'x\0y'])
    assert.throws(() => call('save', { version: 1, text, kind: 'human' }), InputError);
  await writeFile(join(root, '설정', '비정상.txt'), Buffer.from([0xff, 0xff]));
  assert.throws(() => call('read', { path: '설정/비정상.txt' }), InputError);
  await writeFile(join(root, '설정', '대형.md'), Buffer.alloc(2 * 1024 * 1024 + 1));
  assert.throws(() => call('read', { path: '설정/대형.md' }), InputError);
  assert.equal(call('read').version, 1);
});

test('심볼릭 링크와 동일한 이름의 다른 실제 폴더로 교체해도 재시작 뒤 읽기·수정을 거절한다', async (t) => {
  const { call, game, root, reopen, task } = await room(t);
  await rename(root, root + '-saved');
  await symlink(game, root, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => call('list'), InputError);
  await rm(root);
  await mkdir(join(root, '원고'), { recursive: true });
  await writeFile(join(root, title), '교체된 원고');
  const s = await reopen();
  await s.refresh();
  assert.throws(() => call('read'), InputError);
  await assert.rejects(task(), InputError);
  assert.equal(await readFile(join(root, title), 'utf8'), '교체된 원고');
});

test('실제 격리 편집에서 AI 최초 수정 전후와 새 파일의 출처를 함께 보존한다', async (t) => {
  const gate = Promise.withResolvers<void>();
  const { s, root, id, task, drain, call } = await room(t, async (opts) => {
    await gate.promise;
    await writeFile(join(opts.cwd, '제1장.md'), '첫 문장에 한 줄 추가');
    await mkdir(join(opts.cwd, '아래'));
    await writeFile(join(opts.cwd, '아래', '2장.txt'), '다음 장');
    return { report: '반영' };
  });
  await s.refresh();
  await writeFile(join(root, title), '첫 문장');
  const taskId = await task();
  assert.throws(() => call('save', { version: 0, text: '충돌', kind: 'human' }), /AI 편집/);
  const note = call('save', { path: '설정/장소.md', version: 0, text: '도서관', kind: 'human' });
  assert.equal(note.version, 1);
  gate.resolve();
  await drain();
  assert.equal(s.tasks.find((t) => t.id === taskId)?.status, 'review');
  const v = call('export').versions;
  assert.equal(v[0].text, '첫 문장');
  assert.equal(v[0].kind, 'unknown');
  assert.equal(v[1].kind, 'ai');
  assert.equal(v[1].taskId, taskId);
  assert.equal(v[1].roleId, 'novelist');
  assert.equal(v[1].roleName, '소설 작가');
  assert.equal(v[1].request, '첫 술을 뜨는 장면');
  assert.equal(v[1].runVersion, 1);
  assert.equal(v[1].taskNumber, 1);
  assert.equal(v[1].provider, 'codex');
  assert.deepEqual(
    v[1].spans.map((r) => r.kind),
    ['unknown', 'ai'],
  );
  const chapter = call('read', { path: '원고/아래/2장.txt' });
  assert.equal(chapter.version, 1);
  assert.equal(chapter.spans[0].kind, 'ai');
  await assert.rejects(
    s.action({ action: 'mission', projectId: id, title: '개발', request: '편집', develop: true }),
    InputError,
  );
  for (const path of ['원고', '설정'])
    await s.action({ action: 'bind', projectId: id, path, roleId: '' });
  await assert.rejects(task({ scope: '' }), InputError);
});

test('AI 편집 중 외부에서 원고를 바꾸면 작업 결과를 적용하거나 AI 버전으로 기록하지 않는다', async (t) => {
  let target: string;
  const { s, root, task, drain, call } = await room(t, async (opts) => {
    await writeFile(join(opts.cwd, '제1장.md'), 'AI 수정');
    await writeFile(target, '외부 편집');
    return { report: '검토' };
  });
  await s.refresh();
  target = join(root, title);
  call('save', { version: 0, text: '본문', kind: 'human' });
  const id = await task();
  await drain();
  assert.equal(s.tasks.find((t) => t.id === id)?.status, 'failed');
  assert.equal(await readFile(target, 'utf8'), '외부 편집');
  assert.deepEqual(
    call('export').versions.map((v) => v.kind),
    ['human', 'unknown'],
  );
});
