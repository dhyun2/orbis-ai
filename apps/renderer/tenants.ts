import { liveMeetings } from './meetings.ts';
import type { Project, Snapshot } from '@studio/contracts';
import type { Tenant, OfficeTask } from '@studio/office';
import { isActive, missionStages } from '@studio/contracts';

// Keep a linked publisher beside its source even when another project was registered in between.
// Bound the backing canvas to four companies. The project picker changes corridors beyond that.
export function tenantFloor(projects: Project[], level: number, id: string): Tenant[] {
  const roots = new Set(projects.map((p) => p.id));
  const writers = Map.groupBy(projects, (p) => p.writerSourceId);
  const groups = projects
    .filter((p) => !p.writerSourceId || !roots.has(p.writerSourceId))
    .map((p) => [p, ...(writers.get(p.id) ?? [])].filter((a) => a.floors[level]));
  const corridors: Project[][] = [[]];
  for (const group of groups) {
    if (corridors[corridors.length - 1].length + group.length > 4) corridors.push([]);
    corridors[corridors.length - 1].push(...group);
  }
  const current = corridors.find((items) => items.some((p) => p.id === id)) || [];
  return current.map((p) => {
    const floor = p.floors[level];
    const roles = new Map(p.roles.map((role) => [role.id, role]));
    return {
      projectId: p.id,
      name: p.name,
      writer: !!p.writerSourceId,
      floor,
      roles: floor.seats.map((key) => (key ? (roles.get(key) ?? null) : null)),
    };
  });
}

export function companyActivity(
  data: Pick<Snapshot, 'tasks' | 'rooms' | 'missions' | 'projects'>,
  tenants: Tenant[],
  preferred?: string,
) {
  return new Map(
    tenants.map(({ projectId }) => {
      const owns = (item: { projectId: string }) => item.projectId === projectId;
      const mission = data.missions.find((m) => owns(m) && isActive(m));
      const rooms = data.rooms.filter((r) => owns(r) && isActive(r));
      const live = liveMeetings(rooms, projectId, preferred)[0];
      const people = live && data.projects.find((p) => p.id === projectId)?.roles;
      const meeting =
        live && people
          ? {
              id: live.id,
              title: live.title,
              roleIds: live.roleIds,
              speaker: live.status === 'running' ? live.activeRoleId : '',
              participants: live.roleIds.flatMap((id) => {
                const role = people.find((r) => r.id === id);
                return role ? [role] : [];
              }),
            }
          : undefined;
      const tasks: OfficeTask[] = rooms.flatMap((r) =>
        [...(r.activeRoleId ? [r.activeRoleId] : []), ...r.pendingRoleIds].map((roleId) => ({
          roleId,
          status: roleId === r.activeRoleId ? 'running' : 'queued',
          title: r.title,
          id: 'room:' + r.id,
        })),
      );
      if (mission)
        tasks.unshift({
          roleId: 'producer',
          status: 'running',
          id: 'oversight',
          title: mission.title,
          request: missionStages[mission.stage],
        });
      tasks.push(...data.tasks.filter(owns));
      return [projectId, { tasks, mission, meeting }];
    }),
  );
}
