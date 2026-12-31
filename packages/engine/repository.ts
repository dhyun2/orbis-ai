import type { DatabaseSync } from 'node:sqlite';
import { check } from '@studio/contracts';
import type { Records } from './domain.ts';

// Only this adapter knows how domain records are stored. A successful write
// advances the generation before subscribers fetch changes by generation ID.
export class RecordRepository {
  private readonly db: DatabaseSync;
  private readonly upsert;
  private readonly rows;
  private readonly upsertDelivery;
  private readonly modified = new Map<string, number>();
  private readonly onChange?: (generation: number) => void;
  generation = 0;
  constructor(db: DatabaseSync, onChange?: (generation: number) => void) {
    this.db = db;
    db.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, kind TEXT, data TEXT)',
    );
    this.upsert = db.prepare('INSERT OR REPLACE INTO items (id,kind,data) VALUES (?,?,?)');
    this.upsertDelivery = db.prepare(
      "INSERT OR REPLACE INTO items (id,kind,data) VALUES (?,'task',?),(?,'room',?)",
    );
    this.rows = db.prepare('SELECT id,data FROM items WHERE kind=?');
    this.onChange = onChange;
  }
  read<K extends keyof Records>(kind: K): Records[K][] {
    return this.rows.all(kind).map((row) => {
      check(typeof row.data === 'string', '저장 형식을 확인하세요.');
      const value: Records[K] = JSON.parse(row.data);
      check(value?.id === row.id, '저장 항목의 ID가 일치하지 않습니다.');
      return value;
    });
  }
  save<K extends keyof Records>(kind: K, value: Records[K]) {
    this.upsert.run(value.id, kind, JSON.stringify(value));
    this.advance(value.id);
  }
  // One SQLite statement and one generation keep assignments and reports
  // together with their conversation even across an abrupt restart.
  saveDelivery(task: Records['task'], room: Records['room']) {
    this.upsertDelivery.run(task.id, JSON.stringify(task), room.id, JSON.stringify(room));
    this.advance(task.id, room.id);
  }
  saveDiscussion(task: Records['task'], source: Records['room'], meeting: Records['room']) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.upsert.run(task.id, 'task', JSON.stringify(task));
      for (const room of [source, meeting]) this.upsert.run(room.id, 'room', JSON.stringify(room));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    this.advance(task.id, source.id, meeting.id);
  }
  saveAssignment(project: Records['project'], room: Records['room'], task?: Records['task']) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.upsert.run(project.id, 'project', JSON.stringify(project));
      this.upsert.run(room.id, 'room', JSON.stringify(room));
      if (task) this.upsert.run(task.id, 'task', JSON.stringify(task));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    this.advance(project.id, room.id, ...(task ? [task.id] : []));
  }
  // Never expose a partial team to the scheduler or the renderer.
  saveTeam(leader: Records['task'], tasks: Records['task'][]) {
    const batch = [leader, ...tasks];
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const task of batch) this.upsert.run(task.id, 'task', JSON.stringify(task));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    this.advance(...batch.map((t) => t.id));
  }
  advance(...ids: string[]) {
    this.generation++;
    for (const id of ids) this.modified.set(id, this.generation);
    this.onChange?.(this.generation);
  }
  changed(id: string, since: number) {
    return (this.modified.get(id) ?? 0) > since;
  }
}
