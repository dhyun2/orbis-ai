import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm, writeFile, link, symlink, mkdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { parseReport, reportLink } from '@studio/contracts';
import { ReportStore } from '../packages/engine/report-store.ts';

const report = (...items: unknown[]) =>
  '**완료**\r\n\r\n```studio-report\r\n' + JSON.stringify({ items }) + '\r\n```\n';
const file = (path: string) => ({ type: 'file', path });
async function temp(t: test.TestContext) {
  const folder = await mkdtemp(join(tmpdir(), 'studio-artifacts-'));
  const root = join(folder, 'work');
  await mkdir(root);
  const db = new DatabaseSync(':memory:');
  t.after(async () => {
    db.close();
    await rm(folder, { force: true, recursive: true });
  });
  return { folder, root, db, store: new ReportStore(db) };
}
test('허용된 웹 주소만 정규화하고 사용자 정보와 비정상 주소는 거부합니다', () => {
  assert.equal(reportLink('HTTP://LOCALHOST:5173'), 'http://localhost:5173/');
  assert.equal(reportLink('https://example.org:443/글'), 'https://example.org/%EA%B8%80');
  assert.equal(reportLink('http://[::1]:3000'), 'http://[::1]:3000/');
  for (const url of [
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:image/png,abc',
    'https://user:pass@x.net',
    'https://@x.net',
    'http://x.net\\@evil',
    'http:///evil',
    'http://127.1',
    'http://0x7f000001',
    'https://x.net\n',
    'https://xx.com/%0d',
    'http://test..example',
    '//x.net',
    'https://x.net:0',
    null,
  ])
    assert.equal(reportLink(url), '');
});
test('마지막 블록만 읽고 Markdown과 형식 오류 시 원문을 유지합니다', () => {
  const t = report(
    file('원고.txt'),
    { type: 'image', path: './원고.txt' },
    { type: 'link', url: 'https://example.org' },
    null,
    file('../x'),
  );
  const p = parseReport(t, ['원고.txt', '결과.md']);
  assert.equal(p.body, '**완료**');
  assert.equal(p.items.length, 3);
  assert.equal(p.items[1].url, 'https://example.org/');
  assert(p.warnings.length);
  for (const text of [
    t + '다음 내용',
    '```studio-report\n{오류}\n```',
    '```studio-report\n[]\n```',
    '기존 보고서\n',
  ]) {
    assert.equal(parseReport(text).body, text);
    assert.deepEqual(parseReport(text).items, []);
  }
  const bulk = parseReport(
    '글',
    Array.from({ length: 50 }, (_, i) => i + '.txt'),
  );
  assert.equal(bulk.items.length, 24);
  assert(bulk.warnings.length);
});
test('버전별로 원문과 첨부를 보관하고 임시 작업 폴더 삭제 후에도 내보냅니다', async (t) => {
  const { root, store, db } = await temp(t);
  const data = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBAgL0e7kAAAAASUVORK5CYII=',
    'base64',
  );
  const binary = Buffer.from([0, 200, 1, 2]);
  await writeFile(join(root, '안녕.md'), '초고');
  await writeFile(join(root, '화면.png'), data);
  await writeFile(join(root, '모델.bin'), binary);
  await writeFile(join(root, 'fake.png'), '<svg onload="alert()"></svg>');
  const task = {
    taskId: 't',
    version: 1,
    root,
    text: report({ type: 'link', url: 'http://localhost:5173/' }, file('안녕.md'), {
      type: 'image',
      path: 'fake.png',
    }),
    files: ['안녕.md', '화면.png', '모델.bin'],
  };
  const one = await store.capture(task);
  assert.deepEqual(one.warnings, []);
  assert.deepEqual(
    one.items.map((i) => i.preview),
    [undefined, 'text', 'text', 'image', 'none'],
  );
  await writeFile(join(root, '안녕.md'), '한'.repeat(50000));
  await store.capture({ ...task, version: 2 });
  await rm(root, { recursive: true });
  const read = new ReportStore(db);
  assert.equal(read.get('t', 1, 0), null);
  assert.deepEqual(read.get('t', 1, 1), { text: '초고', partial: false });
  assert.equal(read.get('t', 1, 3)?.dataUrl, 'data:image/png;base64,' + data.toString('base64'));
  assert.equal(read.get('t', 1, 4), null);
  assert.deepEqual(read.raw('t', 1, 4), binary);
  assert.equal(read.raw('other', 1, 1), null);
  assert.equal(read.raw('t', 3, 1), null);
  assert.equal(read.raw('t', 1, -1), null);
  assert.deepEqual(read.get('t', 2, 1), { text: '한'.repeat(Math.floor(131072 / 3)), partial: true });
  assert.equal(read.raw('t', 2, 1)?.length, 150000);
});
test('절대 경로, 보호 파일, 상위 경로, 파일과 폴더 링크를 보관하지 않습니다', async (t) => {
  const { folder, root, store, db } = await temp(t);
  await writeFile(join(folder, 'outside.txt'), '비공개');
  const files = [
    'secret.txt',
    '.env',
    'db.sqlite-wal',
    'activity.log',
    'api-key.json',
    'auth.json',
    'id_rsa',
    'log.txt',
  ];
  for (const name of files) await writeFile(join(root, name), '비공개');
  await link(join(folder, 'outside.txt'), join(root, 'alias.txt'));
  files.push('alias.txt', '/etc/passwd', '../outside.txt', 'C:\\outside.txt', '..\\outside.txt');
  if (process.platform !== 'win32') {
    await symlink(folder, join(root, 'escape'));
    await symlink(join(folder, 'outside.txt'), join(root, 'copy.txt'));
    files.push('copy.txt', 'escape/outside.txt');
  }
  const p = await store.capture({ taskId: 't', version: 1, text: '완료', root, files });
  assert.deepEqual(p.items, []);
  assert(p.warnings.length);
  assert.equal(db.prepare('SELECT count(*) AS n FROM report_artifacts').get()?.n, 0);
});
test('큰 파일과 저장 오류가 발생해도 원본 보고를 보존합니다', async (t) => {
  const { root, store, db } = await temp(t);
  await writeFile(join(root, 'large.dat'), Buffer.alloc(8388609));
  await writeFile(join(root, 'small.txt'), '글');
  const input = { root, taskId: 't', version: 1, text: '완료', files: ['large.dat', 'small.txt'] };
  const p = await store.capture(input);
  assert(p.items[0].error);
  assert.equal(store.raw('t', 1, 0), null);
  assert.equal(store.get('t', 1, 1)?.text, '글');
  db.exec('PRAGMA query_only=ON');
  const result = await store.capture({ ...input, version: 2 });
  assert.equal(result.body, '완료');
  assert(result.warnings.length);
  assert.equal(store.raw('t', 2, 1), null);
});
