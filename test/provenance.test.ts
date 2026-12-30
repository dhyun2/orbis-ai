import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Origin, Revision } from '@studio/contracts';
import { createHash } from 'node:crypto';
import { reviseSpans, textChanges } from '@studio/contracts';
import { editText, displayText } from '../apps/renderer/drafts.ts';
import { writeArchive } from '../apps/desktop/archive.ts';

const seed = (text: string, kind: Origin = 'unknown') => ({
  text,
  spans: reviseSpans('', [], text, kind),
});
const parts = (x: Pick<Revision, 'text' | 'spans'>) =>
  x.spans.map((s) => [x.text.slice(s.start, s.end), s.kind]);
test('붙여넣기는 겹치는 단어도 선택 범위 전체의 출처를 따른다', () => {
  const start = seed('밥을 먹고 간다.', 'human');
  const replaced = '밥을 먹고 싶다.';
  const all = editText(start, replaced, replaced.length, 'ai', { start: 0, end: start.text.length });
  assert.deepEqual(parts(all), [[replaced, 'ai']]);
  const old = seed('🌙\r\n밥 한 그릇\r\n끝', 'human');
  const paste = editText(old, '🌙\n밥 두 그릇\n끝', 9, 'unknown', { start: 3, end: 9 });
  assert.deepEqual(parts(paste), [
    ['🌙\r\n', 'human'],
    ['밥 두 그릇', 'unknown'],
    ['\r\n끝', 'human'],
  ]);
});
test('겹치는 음절과 이모지, 윈도우 줄바꿈에서도 편집한 위치만 기록한다', () => {
  const start = seed('하하🌙\r\n나비', 'ai');
  const edit = editText(start, '하하하🌙\n나비', 1, 'human');
  assert.deepEqual(parts(edit), [
    ['하', 'human'],
    [start.text, 'ai'],
  ]);
  const next = editText(edit, '하하하🌔\n나비', 5, 'unknown');
  assert.deepEqual(parts(next), [
    ['하', 'human'],
    ['하하', 'ai'],
    ['🌔', 'unknown'],
    ['\r\n나비', 'ai'],
  ]);
  const deleted = editText(next, '하하🌔\n나비', 0, 'human');
  assert.deepEqual(parts(deleted), [
    ['하하', 'ai'],
    ['🌔', 'unknown'],
    ['\r\n나비', 'ai'],
  ]);
  assert.equal(displayText(deleted.text), '하하🌔\n나비');
});
test('AI가 두 문단을 동시에 고쳐도 그 사이의 직접 작성 구간을 유지한다', () => {
  const x = seed('첫 줄\n두 번째 줄\n마지막 줄', 'human');
  const text = '첫 문장\n두 번째 줄\n마지막 문장';
  const spans = reviseSpans(x.text, x.spans, text, 'ai');
  assert.deepEqual(parts({ text, spans }), [
    ['첫 ', 'human'],
    ['문장', 'ai'],
    ['\n두 번째 줄\n마지막 ', 'human'],
    ['문장', 'ai'],
  ]);
  const changes = textChanges(x.text, text);
  assert.equal(
    changes
      .filter((x) => !x.added)
      .map((x) => x.value)
      .join(''),
    x.text,
  );
  assert.equal(
    changes
      .filter((x) => !x.removed)
      .map((x) => x.value)
      .join(''),
    text,
  );
});
test('창작 기록은 HTML 삽입을 막고 기본 설정에서 비공개 지시문과 피드백을 제외한다', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-archive-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const text = '나비 <script>alert("원문")</script>\r\n';
  const version: Revision = {
    version: 1,
    at: '2026-01-01T00:00:00.000Z',
    hash: createHash('sha256').update(text).digest('hex'),
    taskId: 'job',
    kind: 'ai',
    request: 'private-request',
    feedback: 'private-feedback',
    note: '<img src=x>',
    ...seed(text, 'ai'),
  };
  const record = { path: '원고/이야기.md', versions: [version] };
  const save = await writeArchive(folder, record);
  const html = await readFile(join(save.folder, '창작기록.html'), 'utf8');
  assert(!html.includes('<script>') && !html.includes('<img src=x>'));
  assert(html.includes('&lt;script&gt;'));
  const json = await readFile(join(save.folder, '창작기록.json'), 'utf8');
  for (const file of [html, json]) assert(!file.includes('private-'));
  assert.equal(JSON.parse(json).versions[0].text, text);
  const full = await writeArchive(folder, record, true);
  assert((await readFile(join(full.folder, '창작기록.json'), 'utf8')).includes('private-request'));
});
