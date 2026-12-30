import type { DatabaseSync } from 'node:sqlite';
import { check } from '@studio/contracts';
import type { Records } from './domain.ts';

// Only this adapter knows how domain records are stored. A successful write
// advances the generation before subscribers fetch changes by generation ID.
export class RecordRepository {
  private readonly upsert;
  private readonly rows;
  private readonly modified = new Map<string, number>();
  private readonly onChange?: (generation: number) => void;
  generation = 0;
  constructor(db: DatabaseSync, onChange?: (generation: number) => void) {
    db.exec(
      'PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, kind TEXT, data TEXT)',
    );
    this.upsert = db.prepare('INSERT OR REPLACE INTO items (id,kind,data) VALUES (?,?,?)');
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
  advance(id?: string) {
    this.generation++;
    if (id !== undefined) this.modified.set(id, this.generation);
    this.onChange?.(this.generation);
  }
  changed(id: string, since: number) {
    return (this.modified.get(id) ?? 0) > since;
  }
}
