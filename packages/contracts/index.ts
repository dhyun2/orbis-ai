export { discussionPeer } from './discussion-request.ts';
export { resolveChat } from './chat-request.ts';
export { pairedOffice } from './team-office.ts';
export * from './delegation.ts';
export { ownershipIndex } from './ownership.ts';
import type { Snapshot } from './domain.ts';
export type * from './domain.ts';
export type * from './manuscript.ts';
export * from './provenance.ts';
export * from './report.ts';
export * from './looks.ts';
export * from './interiors.ts';
export const desksPerFloor = 12;
export const missionStages = {
  planning: '인원 선정',
  independent: '독립 의견',
  discussion: '상호 토론',
  assigning: '업무 배분',
  preparing: '공간 준비',
  working: '개별 작업',
  testing: '자동 검사',
  auditing: '독립 QA',
  summarizing: '종합보고',
  merged: '승인 반영',
};
export const isActive = (t: { status: string }) => t.status === 'running' || t.status === 'queued';
export const maxSeats = 6;
export class InputError extends Error {}
export function check(value: unknown, message: string): asserts value {
  if (!value) throw new InputError(message);
}
function mergeRows<T extends { id: string; updated?: string; void?: boolean }>(
  previous: T[],
  updates: T[],
  sorted = false,
) {
  if (!updates.length) return previous;
  const map = new Map(previous.map((row) => [row.id, row]));
  for (const row of updates) {
    if (row.void) map.delete(row.id);
    else map.set(row.id, row);
  }
  const items = [...map.values()];
  return sorted ? items.sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? '')) : items;
}
function stable<T>(previous: T, next: T) {
  return previous === next || JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}
// A single reducer consumes IPC snapshots and per-row revisions. Unchanged arrays retain identity.
export function mergeState(previous: Snapshot | null | undefined, update: Snapshot): Snapshot {
  if (!previous) return update;
  if (previous.generation >= update.generation) return previous;
  if (!update.delta) return update;
  return {
    ...update,
    delta: false,
    // Structured clones give unchanged CLI metadata new object identities.
    connection: stable(previous.connection, update.connection),
    claude: stable(previous.claude, update.claude),
    models: stable(previous.models, update.models),
    projects: mergeRows(previous.projects, update.projects),
    entries: mergeRows(previous.entries, update.entries),
    tasks: mergeRows(previous.tasks, update.tasks, true),
    missions: mergeRows(previous.missions || [], update.missions || [], true),
    rooms: mergeRows(previous.rooms, update.rooms, true),
  };
}
