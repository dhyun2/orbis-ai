import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import type {
  Span,
  Origin,
  RevisionDetails,
  HistoryItem,
  Revision,
  RevisionView,
  DiskEntry,
  ManuscriptList,
  ManuscriptArchive,
} from '@studio/contracts';
export type { Revision, RevisionView, ManuscriptList, ManuscriptArchive } from '@studio/contracts';
import type { StudioRequest } from '@studio/contracts/ipc';
import type { EngineProject, EngineTask, EngineRun } from './domain.ts';
import { isUtf8 } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { check, reviseSpans, spliceSpans } from '@studio/contracts';
import { allowedName, gameRoot } from '@studio/workspace';

// Import is an offline migration operation, not exposed over Electron IPC.
type ExternalRequest = Extract<StudioRequest, { action: 'manuscript' }>;
export interface ManuscriptInput extends Omit<ExternalRequest, 'action' | 'op'> {
  action?: 'manuscript';
  op: ExternalRequest['op'] | 'import';
  source?: Partial<RevisionDetails['source']>;
}
type DiskCopy = ReturnType<typeof inspect>;
const maxBytes = 2 * 1024 * 1024;
const folders = ['원고', '설정'];
const validKind = (kind: unknown): kind is Origin =>
  typeof kind === 'string' && ['human', 'ai', 'unknown'].includes(kind);
const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const stale = '원고가 변경되었습니다. 최신 버전을 다시 열고 수정 내용을 확인하세요.';
const invalidPath = '원고 또는 설정 폴더의 일반 .md, .txt 파일을 선택하세요.';
const sizeError = '2 MiB 이내의 UTF-8 텍스트 파일만 편집할 수 있습니다.';
const supported = (path: string) => /\.(md|txt)$/i.test(path);

function label(value = '', limit = 1000) {
  check(
    typeof value === 'string' && value.length <= limit && value.isWellFormed() && !value.includes('\0'),
    '입력 길이나 허용되지 않는 문자를 확인하세요.',
  );
  return value.trim();
}
function validateText(text: unknown) {
  check(
    typeof text === 'string' &&
      text.isWellFormed() &&
      !text.includes('\0') &&
      Buffer.byteLength(text) <= maxBytes,
    sizeError,
  );
  return text;
}
function decode(data: Buffer) {
  check(data.length <= maxBytes && isUtf8(data), sizeError);
  // Preserve a UTF-8 BOM, CRLFs and the final newline for reproducible hashes.
  return validateText(data.toString('utf8'));
}
function position(text: string, n: unknown): n is number {
  return (
    typeof n === 'number' &&
    Number.isSafeInteger(n) &&
    n >= 0 &&
    n <= text.length &&
    !(n < text.length && text.charCodeAt(n) >= 0xdc00 && text.charCodeAt(n) <= 0xdfff)
  );
}
function compact(text: string, spans: Span[]) {
  const error = '원고의 작성 구간이 올바르지 않습니다.';
  check(Array.isArray(spans) && spans.length <= text.length, error);
  const result: Span[] = [];
  let offset = 0;
  for (const range of spans) {
    check(
      range?.start === offset &&
        position(text, range.end) &&
        range.end > offset &&
        validKind(range.kind),
      error,
    );
    const previous = result.at(-1);
    if (previous && previous.kind === range.kind) previous.end = range.end;
    else result.push({ start: offset, end: range.end, kind: range.kind });
    offset = range.end;
  }
  check(offset === text.length, error);
  return result;
}

// Keep the identity across restarts so replacing a workspace with another
// real directory at the same path cannot silently join its revision history.
export function writerIdentity(path: string) {
  try {
    const stat = lstatSync(path, { bigint: true });
    if (stat.isDirectory() && realpathSync(path) === path)
      return [stat.dev, stat.ino, stat.birthtimeNs].join('/');
  } catch {
    // A disconnected project should not prevent other projects from opening.
  }
  return '';
}
export function verifyWriter(p: EngineProject) {
  check(
    p.writerSourceId &&
      p.writerIdentity &&
      writerIdentity(p.path) === p.writerIdentity &&
      !gameRoot(p) &&
      !p.guard,
    '작가실의 등록된 폴더와 위치를 확인하세요.',
  );
}
function directory(path: string) {
  return (
    lstatSync(path, { throwIfNoEntry: false })?.isDirectory() && realpathSync.native(path) === path
  );
}

function location(p: EngineProject, path: string) {
  verifyWriter(p);
  check(
    typeof path === 'string' && path.length < 1800 && path.isWellFormed() && supported(path),
    invalidPath,
  );
  const parts = path.split('/');
  check(parts.length >= 2 && folders.includes(parts[0]) && parts.every(allowedName), invalidPath);
  const file = parts.pop();
  check(file, invalidPath);
  let folder = p.path;
  for (const part of parts) {
    folder = join(folder, part);
    check(directory(folder), invalidPath);
  }
  return join(folder, file);
}

function inspect(p: EngineProject, path: string) {
  const file = location(p, path);
  const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
  if (!stat) return { file };
  // Reject aliases with different casing or normalization on macOS/Windows.
  // One physical file must have exactly one revision key.
  check(stat.isFile() && stat.nlink === 1n && realpathSync.native(file) === file, invalidPath);
  const fd = openSync(
    file,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  );
  try {
    const open = fstatSync(fd, { bigint: true });
    check(open.dev === stat.dev && open.ino === stat.ino && open.nlink === 1n, invalidPath);
    check(open.size <= maxBytes, sizeError);
    const text = decode(readFileSync(fd));
    return { file, text, hash: digest(text), mode: Number(open.mode & 0o777n) };
  } finally {
    closeSync(fd);
  }
}
function write(p: EngineProject, path: string, original: DiskCopy, text: string) {
  check(inspect(p, path).hash === original.hash, stale);
  if (original.text === text) return;
  if (!original.hash) {
    writeFileSync(original.file, text, { flag: 'wx', mode: 0o600, flush: true });
    return;
  }
  const stage = join(dirname(original.file), '.studio-' + randomUUID() + '.tmp');
  writeFileSync(stage, text, { flag: 'wx', mode: original.mode, flush: true });
  try {
    check(inspect(p, path).hash === original.hash, stale);
    renameSync(stage, original.file);
  } finally {
    rmSync(stage, { force: true });
  }
}

function filesOnDisk(p: EngineProject) {
  const files: DiskEntry[] = [];
  let visited = 0;
  function visit(path: string) {
    const dir = join(p.path, path);
    if (!directory(dir)) return;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      check(++visited <= 10000, '파일이 너무 많습니다. 작가실의 폴더를 나눠 주세요.');
      if (!allowedName(item.name)) continue;
      const key = path + '/' + item.name;
      if (key.length >= 1800) continue;
      if (item.isDirectory()) visit(key);
      else if (item.isFile() && supported(key)) {
        const stat = lstatSync(join(dir, item.name), { throwIfNoEntry: false });
        if (stat?.isFile() && stat.nlink === 1)
          files.push({ path: key, bytes: stat.size, modified: stat.mtime.toISOString() });
      }
    }
  }
  for (const folder of folders) visit(folder);
  return files.sort((a, b) => a.path.localeCompare(b.path, 'ko', { numeric: true }));
}

type RevisionRow = Record<string, SQLOutputValue>;
function metadata(row: RevisionRow): HistoryItem {
  check(typeof row.details === 'string', '원고 이력을 확인하세요.');
  const details: HistoryItem = JSON.parse(row.details);
  check(
    Number.isInteger(details?.version) && validKind(details.kind) && typeof details.hash === 'string',
    '원고 버전을 확인하세요.',
  );
  return details;
}
function unpack(row: RevisionRow): Revision;
function unpack(row: RevisionRow | undefined): Revision | undefined;
function unpack(row: RevisionRow | undefined): Revision | undefined {
  if (!row) return;
  check(typeof row.text === 'string' && typeof row.spans === 'string', '저장된 원고를 확인하세요.');
  const spans: Span[] = JSON.parse(row.spans);
  check(Array.isArray(spans), '원고 구간을 확인하세요.');
  return { ...metadata(row), text: row.text, spans };
}

export class Manuscripts {
  private readonly db;
  private readonly latest;
  private readonly byVersion;
  private readonly history;
  private readonly versions;
  private readonly index;
  private readonly insert;
  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS manuscript_revisions (
      project TEXT NOT NULL, path TEXT NOT NULL, version INTEGER NOT NULL,
      details TEXT NOT NULL, text TEXT NOT NULL, spans TEXT NOT NULL,
      PRIMARY KEY(project, path, version)
    ) WITHOUT ROWID`);
    const select = ' FROM manuscript_revisions WHERE project=? AND path=?';
    this.latest = db.prepare('SELECT *' + select + ' ORDER BY version DESC LIMIT 1');
    this.byVersion = db.prepare('SELECT *' + select + ' AND version=?');
    this.history = db.prepare('SELECT details' + select + ' ORDER BY version DESC');
    this.versions = db.prepare('SELECT *' + select + ' ORDER BY version');
    this.index = db.prepare(
      'SELECT path, MAX(version) AS version FROM manuscript_revisions WHERE project=? GROUP BY path',
    );
    this.insert = db.prepare(
      'INSERT INTO manuscript_revisions (project,path,version,details,text,spans) VALUES (?,?,?,?,?,?)',
    );
  }

  // Only the per-file API reads bodies. Normal Studio snapshots and project
  // notifications never carry text, provenance ranges or task prompts.
  view(p: EngineProject, path: string, row?: Revision): RevisionView {
    check(row, '원고 버전을 찾을 수 없습니다.');
    const history = this.history.all(p.id, path).map(metadata);
    return { path, ...row, history };
  }
  previous(p: EngineProject, path: string, version?: number) {
    check(
      typeof version === 'number' && Number.isSafeInteger(version) && version > 0,
      '버전을 선택하세요.',
    );
    const row = unpack(this.byVersion.get(p.id, path, version));
    check(row, '원고 버전을 찾을 수 없습니다.');
    return row;
  }
  append(
    p: EngineProject,
    path: string,
    head: Revision | undefined,
    text: string,
    details: RevisionDetails,
    spans?: Span[],
    disk?: DiskCopy,
  ): Revision {
    const version = (head?.version || 0) + 1;
    const info = { ...details, version, at: new Date().toISOString(), hash: digest(text) };
    const ranges = compact(
      text,
      spans ?? reviseSpans(head?.text || '', head?.spans || [], text, details.kind),
    );
    // Insert before publishing, with the primary key guarding concurrent
    // revisions. A stale/failed write rolls back the pending snapshot.
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.insert.run(p.id, path, version, JSON.stringify(info), text, JSON.stringify(ranges));
      if (disk) write(p, path, disk, text);
      this.db.exec('COMMIT');
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
    return { ...info, text, spans: ranges };
  }
  observe(p: EngineProject, path: string, disk: DiskCopy) {
    const head = unpack(this.latest.get(p.id, path));
    check(disk.hash || !head, '기존 원고 파일이 없습니다. 파일 위치를 확인하세요.');
    if (disk.hash === head?.hash) return head;
    check(disk.text !== undefined, stale);
    return this.append(p, path, head, disk.text, {
      kind: 'unknown',
      external: true,
      note: head ? '앱 밖에서 바뀐 원고' : '기존 파일의 최초 확인본',
    });
  }
  request(
    p: EngineProject,
    d: ManuscriptInput,
    busy: boolean,
  ): ManuscriptList | ManuscriptArchive | RevisionView {
    verifyWriter(p);
    const { op, path } = d;
    if (op === 'list') {
      const versions = new Map(
        this.index.all(p.id).map(({ path, version }) => [String(path), Number(version)]),
      );
      return { files: filesOnDisk(p).map((f) => ({ ...f, version: versions.get(f.path) || 0 })) };
    }
    check(
      ['read', 'save', 'attribute', 'restore', 'import', 'export'].includes(op),
      '원고 작업을 선택하세요.',
    );
    check(typeof path === 'string', invalidPath);
    const editing = !['read', 'export'].includes(op);
    check(!editing || !busy, 'AI 편집이 끝나면 원고를 다시 열어 저장하세요.');
    const disk = inspect(p, path);
    const head = this.observe(p, path, disk);
    if (op === 'read')
      return this.view(p, path, d.version === undefined ? head : this.previous(p, path, d.version));
    if (op === 'export') {
      check(head, '원고를 찾을 수 없습니다.');
      return { path, versions: this.versions.all(p.id, path).map((row) => unpack(row)) };
    }
    const version = op === 'import' ? (d.version ?? 0) : d.version;
    check(version === (head?.version || 0), stale);
    const note = label(d.note);
    const author = label(d.author, 80);
    const details: RevisionDetails = { kind: 'human', note, ...(author ? { author } : {}) };
    let text: string, spans: Span[] | undefined;
    if (op === 'attribute') {
      const { start, end, kind } = d;
      check(
        head &&
          validKind(kind) &&
          position(head.text, start) &&
          position(head.text, end) &&
          end > start,
        '표시할 구간을 선택하세요.',
      );
      check(note, '작성자 표시를 바꾼 근거를 입력하세요.');
      text = head.text;
      spans = spliceSpans(head.spans, start, end, end - start, kind);
      details.attribution = { start, end, kind };
    } else if (op === 'restore') {
      check(head, '원고를 찾을 수 없습니다.');
      const previous = this.previous(p, path, d.restoreVersion);
      text = previous.text;
      spans = previous.spans;
      details.restoreVersion = previous.version;
    } else if (op === 'import') {
      check(!head && d.source && typeof d.source === 'object', '새 원고와 출처를 확인하세요.');
      text = validateText(d.text);
      details.kind = 'unknown';
      details.source = {
        path: label(d.source.path, 4096),
        commit: label(d.source.commit, 128),
        sourceHash: label(d.source.sourceHash, 128) || digest(text),
        note: label(d.source.note),
      };
      check(details.source.path, '원본 위치를 입력하세요.');
    } else {
      check(validKind(d.kind), '작성 주체를 선택하세요.');
      text = validateText(d.text);
      details.kind = d.kind;
      if (d.spans !== undefined) {
        // A single save can contain typed text and multiple pasted fragments.
        // The editor's precise user declarations take precedence over a diff.
        spans = compact(text, d.spans);
        details.declared = true;
      }
      if (head && text === head.text) {
        check(
          !spans || JSON.stringify(spans) === JSON.stringify(head.spans),
          '작성자 표시 변경은 근거를 남겨 주세요.',
        );
        return this.view(p, path, head);
      }
    }
    return this.view(p, path, this.append(p, path, head, text, details, spans, disk));
  }

  publish(
    p: EngineProject,
    path: string,
    data: Buffer,
    expected: string | undefined,
    task: EngineTask,
    run: EngineRun,
  ) {
    const text = decode(data);
    const disk = inspect(p, path);
    check(disk.hash === expected, stale);
    const head = this.observe(p, path, disk);
    this.append(
      p,
      path,
      head,
      text,
      {
        kind: 'ai',
        note: 'AI 편집 반영',
        taskId: task.id,
        taskNumber: task.number,
        taskTitle: task.title,
        request: task.request,
        feedback: run.feedback,
        runVersion: run.version,
        roleId: task.roleId,
        roleName: task.roleName,
        provider: run.role.provider,
        model: run.role.model,
        ...(task.missionId ? { missionId: task.missionId } : {}),
      },
      undefined,
      disk,
    );
  }
}
