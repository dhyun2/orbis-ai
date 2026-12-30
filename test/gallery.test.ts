import assert from 'node:assert/strict';
import test from 'node:test';
import type { ReportItem, Run, Task } from '@studio/contracts';
import { collectImages, filterImages, imageQueue } from '../apps/renderer/gallery.ts';

test('현재 프로젝트의 이미지와 원본 첨부 순번을 버전별로 보존한다', () => {
  const image: ReportItem = { type: 'image', preview: 'image', title: '표지', path: 'cover.png' };
  const run: Run = {
    version: 1,
    provider: 'codex',
    model: '',
    effort: '',
    created: '2026-01-01',
    status: 'review',
    feedback: '',
    write: true,
    events: [],
    items: [{ type: 'link', title: '참고', url: 'https://example.com' }, image],
  };
  const task: Task = {
    id: 'task',
    projectId: 'novel',
    roleId: 'artist',
    roleName: '삽화가',
    title: '책 표지',
    request: '',
    scope: '',
    created: run.created,
    updated: run.created,
    number: 1,
    status: 'review',
    runs: [
      run,
      {
        ...run,
        version: 2,
        items: [
          { ...image, type: 'file', caption: '최종본' },
          { ...image, error: '누락' },
          { ...image, preview: 'none' },
        ],
      },
    ],
  };
  const found = collectImages('novel', [
    task,
    { ...task, id: 'other', projectId: 'game' },
    { ...task, id: 'private', control: true },
  ]);
  assert.deepEqual(
    found.map((x) => [x.version, x.index]),
    [
      [2, 0],
      [1, 1],
    ],
  );
  assert.notEqual(found[0].key, found[1].key);
  assert.deepEqual(filterImages(found, '최종본'), [found[0]]);
  assert.deepEqual(filterImages(found, '삽화가'), found);
  assert.deepEqual(filterImages(found, 'v1'), [found[1]]);
});

test('미리보기 동시 요청을 세 건으로 제한하고 취소된 결과와 외부 주소를 제외한다', async () => {
  const reads = Array.from({ length: 6 }, () => Promise.withResolvers<{ dataUrl: string }>());
  const calls: number[] = [];
  const queue = imageQueue(async (request) => {
    assert.equal(request.action, 'artifact');
    assert.equal(request.op, 'preview');
    calls.push(request.index);
    return reads[request.index].promise;
  });
  const output: { src?: string; error?: string }[] = [];
  const add = (index: number, thumb: boolean) =>
    queue({ projectId: 'p', id: 't', version: 1, index }, thumb, (result) => output.push(result));
  const cancel = add(0, false);
  add(1, false);
  add(2, false);
  const drop = add(3, true);
  add(4, true);
  add(5, false);
  assert.deepEqual(calls, [0, 1, 2]);
  cancel();
  drop();
  const valid = 'data:image/png;base64,AAAA';
  const settle = async (index: number, dataUrl: string) => {
    reads[index].resolve({ dataUrl });
    await new Promise<void>((resolve) => setImmediate(resolve));
  };
  await settle(0, valid);
  assert.deepEqual(calls, [0, 1, 2, 5]);
  assert.equal(output.length, 0);
  await settle(5, valid);
  await settle(4, 'https://example.com/image.png');
  await settle(1, 'data:image/svg+xml;base64,AAAA');
  await settle(2, 'file:///file.png');
  assert.deepEqual(calls, [0, 1, 2, 5, 4]);
  assert.deepEqual(
    output.map((r) => r.src),
    [valid, undefined, undefined, undefined],
  );
  assert.ok(output.slice(1).every((r) => r.error));
});
