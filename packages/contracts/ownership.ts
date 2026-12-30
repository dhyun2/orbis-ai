// This index contains paths and role IDs only. Rebuild after every assignment
// change and at the point of application. Disk checks stay on the main side.
export function ownershipIndex(
  areas: readonly { path: string; ids: string[] }[],
  roles: readonly { id: string; name?: string }[],
) {
  const names = new Map(roles.map((role) => [role.id, role.name]));
  const paths = new Map<string, string[]>();
  const parents = new Set<string>();
  for (const { path, ids } of areas) {
    paths.set(path, ids);
    for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1))
      parents.add(path.slice(0, i));
  }
  return (path: string) => {
    let key = path;
    while (key && !paths.has(key)) {
      const i = key.lastIndexOf('/');
      if (i === -1) break;
      key = key.slice(0, i);
    }
    const owners = paths.get(key) ?? [];
    return {
      owners,
      label: owners.length ? names.get(owners[0]) || '담당자 없음' : '미배정',
      mixed: parents.has(path),
    };
  };
}
