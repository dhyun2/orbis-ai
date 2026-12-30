import type { DatabaseSync } from 'node:sqlite';
import { type ReportItem, parseReport } from '@studio/contracts';
import { readArtifact } from '@studio/workspace';

const budget = 24 * 1024 * 1024;
const previewLimit = 128 * 1024;
const validKey = (taskId: string, version: number, index: number) =>
  typeof taskId === 'string' &&
  taskId.length > 0 &&
  taskId.length <= 256 &&
  Number.isSafeInteger(version) &&
  version > 0 &&
  Number.isSafeInteger(index) &&
  index >= 0;
export class ReportStore {
  private readonly db;
  private readonly insert;
  private readonly select;
  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(
      'CREATE TABLE IF NOT EXISTS report_artifacts (task TEXT NOT NULL, version INTEGER NOT NULL, position INTEGER NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(task,version,position)) WITHOUT ROWID',
    );
    this.insert = db.prepare(
      'INSERT INTO report_artifacts (task,version,position,mime,data) VALUES (?,?,?,?,?)',
    );
    this.select = db.prepare(
      'SELECT mime,data FROM report_artifacts WHERE task=? AND version=? AND position=?',
    );
  }

  async capture({
    taskId,
    version,
    root,
    text,
    files = [],
  }: {
    taskId: string;
    version: number;
    root: string;
    text: string;
    files?: string[];
  }) {
    const { body, items: requested, warnings } = parseReport(text, files);
    const items: ReportItem[] = [],
      pending = [];
    let remaining = budget,
      excluded = 0;
    for (const item of requested) {
      if (item.type === 'link') {
        items.push(item);
        continue;
      }
      if (!item.path) {
        excluded++;
        continue;
      }
      const file = await readArtifact(root, item.path, remaining).catch(() => null);
      if (!file) {
        excluded++;
        continue;
      }
      if ('error' in file) {
        items.push({ ...item, size: file.size, preview: 'none', error: file.error });
        continue;
      }
      const preview = file.mime.startsWith('image/')
        ? 'image'
        : file.mime === 'text/plain'
          ? 'text'
          : 'none';
      pending.push({ index: items.length, mime: file.mime, data: file.data });
      remaining -= file.size;
      items.push({ ...item, type: preview === 'image' ? 'image' : 'file', preview, size: file.size });
    }
    if (excluded)
      warnings.push('보호된 파일 또는 읽을 수 없는 파일 ' + excluded + '개를 제외했습니다.');
    // No awaits inside the transaction. A failed attachment must not lose the report.
    if (pending.length) {
      let active = false;
      try {
        if (!validKey(taskId, version, 0)) throw Error();
        this.db.exec('SAVEPOINT capture_report');
        active = true;
        for (const { index, mime, data } of pending)
          this.insert.run(taskId, version, index, mime, data);
        this.db.exec('RELEASE capture_report');
      } catch {
        if (active && this.db.isTransaction)
          this.db.exec('ROLLBACK TO capture_report; RELEASE capture_report');
        for (const { index } of pending) {
          items[index].preview = 'none';
          items[index].error = '파일을 보관하지 못했습니다.';
        }
        warnings.push('결과물 저장에 실패해 보고서와 목록만 남겼습니다.');
      }
    }
    return { body, items, warnings };
  }

  get(taskId: string, version: number, index: number) {
    if (!validKey(taskId, version, index)) return null;
    const row = this.select.get(taskId, version, index);
    if (!row || !(row.data instanceof Uint8Array) || typeof row.mime !== 'string') return null;
    const data = Buffer.from(row.data);
    if (/^image\/(?:png|jpeg|webp|gif)$/.test(row.mime))
      return { dataUrl: 'data:' + row.mime + ';base64,' + data.toString('base64') };
    if (row.mime !== 'text/plain') return null;
    let end = Math.min(data.length, previewLimit);
    while (end && (data[end] & 192) === 128) end--;
    return { text: data.toString('utf8', 0, end), partial: end < data.length };
  }

  raw(taskId: string, version: number, index: number) {
    if (!validKey(taskId, version, index)) return null;
    const row = this.select.get(taskId, version, index);
    return row?.data instanceof Uint8Array ? Buffer.from(row.data) : null;
  }
}
