import type { AgentConfig, Room, Task } from '@studio/contracts';
import { isActive } from '@studio/contracts';

// The same role ID can exist in multiple companies. A room override belongs
// only to this turn. An in-flight job takes priority over a queued turn.
export function activeAgents(tasks: readonly Task[], rooms: readonly Room[]) {
  const result = new Map<string, Map<string, AgentConfig>>();
  function apply(projectId: string, roleId: string, config: AgentConfig | undefined) {
    const team = result.get(projectId) ?? new Map<string, AgentConfig>();
    if (!config) {
      team.delete(roleId);
      return;
    }
    team.set(roleId, { provider: config.provider, model: config.model, effort: config.effort });
    result.set(projectId, team);
  }
  const waiting = rooms.filter(isActive);
  // Keep a participant's badge at the table until the meeting finishes.
  for (const room of waiting) {
    if (room.roleIds.length < 2) continue;
    for (const id of room.roleIds)
      if (room.models && Object.hasOwn(room.models, id)) apply(room.projectId, id, room.models[id]);
  }
  for (const room of waiting) {
    for (const id of room.pendingRoleIds)
      if (room.models && Object.hasOwn(room.models, id)) apply(room.projectId, id, room.models[id]);
  }
  for (const task of tasks) {
    if (task.status === 'running') apply(task.projectId, task.roleId, task.runs.at(-1));
  }
  for (const room of waiting) {
    const id = room.activeRoleId;
    if (room.status === 'running' && id)
      apply(
        room.projectId,
        id,
        room.models && Object.hasOwn(room.models, id) ? room.models[id] : undefined,
      );
  }
  return result;
}
