export * from './provenance.mjs';
export * from './report.mjs';
export * from './looks.mjs';
export * from './interiors.mjs';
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
export const actions = [
  'register',
  'look',
  'floor',
  'renameFloor',
  'decorate',
  'editRoom',
  'reportSpec',
  'handoff',
  'mergeFile',
  'declineFile',
  'extend',
  'writersRoom',
  'seat',
  'mission',
  'checkMission',
  'stopMission',
  'approveMerge',
  'discardTrees',
  'refresh',
  'reload',
  'role',
  'entry',
  'settle',
  'void',
  'room',
  'say',
  'stopRoom',
  'invite',
  'task',
  'cancel',
  'accept',
  'revise',
  'bind',
  'provider',
  'choose',
  'tree',
  'preview',
];
export const isActive = (t) => t.status === 'running' || t.status === 'queued';
export const maxSeats = 6;
export class InputError extends Error {}
export function check(value, message) {
  if (!value) throw new InputError(message);
}
function mergeRows(previous, updates, sorted = false) {
  if (!updates.length) return previous;
  const map = new Map(previous.map((row) => [row.id, row]));
  for (const row of updates) {
    if (row.void) map.delete(row.id);
    else map.set(row.id, row);
  }
  const items = [...map.values()];
  return sorted ? items.sort((a, b) => b.updated.localeCompare(a.updated)) : items;
}
// A single reducer consumes IPC snapshots and per-row revisions. Unchanged arrays retain identity.
export function mergeState(previous, update) {
  if (!previous || !update.delta) return update;
  if (previous.generation >= update.generation) return previous;
  return {
    ...update,
    delta: false,
    projects: mergeRows(previous.projects, update.projects),
    entries: mergeRows(previous.entries, update.entries),
    tasks: mergeRows(previous.tasks, update.tasks, true),
    missions: mergeRows(previous.missions || [], update.missions || [], true),
    rooms: mergeRows(previous.rooms, update.rooms, true),
  };
}
