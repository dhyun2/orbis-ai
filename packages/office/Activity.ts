import type { Activity, OfficeTask, Occupant } from './model.ts';

// A snapshot may contain years of reports. Scan tasks once per company and
// retain only the items needed for the desk label and its latest report.
interface RoleTasks {
  first: OfficeTask;
  running?: OfficeTask;
  queued?: OfficeTask;
  record?: OfficeTask;
}
export function indexActivity(tasks: readonly OfficeTask[]) {
  const groups = new Map<string, RoleTasks>();
  for (const task of tasks) {
    let group = groups.get(task.roleId);
    if (!group) {
      group = { first: task };
      groups.set(task.roleId, group);
    }
    if (task.status === 'running') group.running ??= task;
    if (task.status === 'queued') group.queued ??= task;
    if (!task.id.startsWith('room:')) group.record ??= task;
  }
  return (role: Occupant): Activity => {
    if (!role) return { label: '빈자리' };
    const group = groups.get(role.id);
    return group ? describe(group) : { label: '배정 가능' };
  };
}

const statusNames: Record<string, string> = {
  running: '작업 중',
  queued: '순서 대기',
  submitted: '총괄 제출',
  review: '검토 대기',
  accepted: '채택',
  cancelled: '중지',
  failed: '실행 실패',
};
function describe(group: RoleTasks): Activity {
  const current = group.running ?? group.queued ?? group.first;
  const chat = current.id.startsWith('room:');
  const run = current.runs?.at(-1);
  const label =
    chat && current.status === 'running' ? '대화 중' : (statusNames[current.status] ?? '배정 가능');
  const text = run?.report || run?.error || run?.events?.at(-1)?.text || current.request;
  const excerpt = text
    ?.replace(/[*_#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 210);
  return {
    current,
    label,
    excerpt,
    chat,
    active: current.status === 'running',
    review: current.status === 'review',
    record: chat ? group.record : current,
  };
}
