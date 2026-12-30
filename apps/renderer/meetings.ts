import { isActive, type Room } from '@studio/contracts';

// A managed room survives the meeting for QA and dispatch. Being managed
// alone must never pull staff out of their actual jobs. Avoid sorting by
// updated: each new reply would then reshuffle concurrent meetings.
export function liveMeetings(rooms: readonly Room[], projectId: string, preferred?: string) {
  return rooms
    .filter((r) => r.projectId === projectId && r.roleIds.length > 1 && isActive(r))
    .sort(
      (a, b) =>
        Number(b.id === preferred) - Number(a.id === preferred) ||
        Number(b.status === 'running') - Number(a.status === 'running') ||
        Number(!!b.managed) - Number(!!a.managed) ||
        (b.messages[0]?.time ?? '').localeCompare(a.messages[0]?.time ?? '') ||
        a.id.localeCompare(b.id),
    );
}
export function currentDiscussion(room: Room) {
  const start = room.messages.findLastIndex((m) => m.roleId === 'director' || m.moderator);
  const question = start < 0 ? undefined : room.messages[start];
  const replies = room.messages.slice(start + 1).filter((m) => m.mode !== 'dispatch');
  const speaker = room.status === 'running' ? room.activeRoleId : '';
  return { question, replies, speaker };
}
