import { isActive, missionStages } from '@studio/contracts';

// Keep a linked publisher beside its source even when another project was registered in between.
// Bound the backing canvas to four companies. The project picker changes corridors beyond that.
export function tenantFloor(projects, level, id) {
  const roots = new Set(projects.map((p) => p.id));
  const groups = projects
    .filter((p) => !roots.has(p.writerSourceId))
    .map((p) =>
      [p, ...projects.filter((other) => other.writerSourceId === p.id)].filter((a) => a.floors[level]),
    );
  const corridors = [[]];
  for (const group of groups) {
    if (corridors.at(-1).length + group.length > 4) corridors.push([]);
    corridors.at(-1).push(...group);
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
      roles: floor.seats.map((key) => roles.get(key) || null),
    };
  });
}

export function companyActivity(data, tenants) {
  return new Map(
    tenants.map(({ projectId }) => {
      const owns = (item) => item.projectId === projectId;
      const mission = data.missions.find((m) => owns(m) && isActive(m));
      const rooms = data.rooms.filter((r) => owns(r) && isActive(r));
      const meeting = rooms.find((r) => r.roleIds.length > 1);
      const tasks = rooms.flatMap((r) =>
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
