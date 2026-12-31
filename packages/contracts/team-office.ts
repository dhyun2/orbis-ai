import type { Floor, Role } from './domain.ts';

// The two upper bays retain their saved seat numbers. A single department
// spanning both bays shares a door, a sign and a single leader's desk.
export function pairedOffice(
  floor: Pick<Floor, 'seats' | 'rooms'>,
  roles: readonly (Pick<Role, 'id' | 'name' | 'parentId'> | null)[],
) {
  const [left, right] = floor.rooms;
  if (!left || !right || left.removed || right.removed) return null;
  const byId = new Map(roles.flatMap((r) => (r ? [[r.id, r] as const] : [])));
  const seats = floor.seats.slice(0, 6).map((id) => (id ? byId.get(id) : null));
  const occupied = seats.flatMap((r, i) => (r ? [i] : []));
  if (occupied.length < 4 || seats.includes(undefined)) return null;
  const leadIndex = occupied.find((i) =>
    occupied.every((j) => j === i || seats[j]?.parentId === seats[i]?.id),
  );
  if (leadIndex === undefined) return null;
  const members = occupied.filter((i) => i !== leadIndex);
  const name =
    left.name === '작업실 1'
      ? seats[leadIndex]!.name
      : left.name.replace(/\s*1실$/u, '').trim() || seats[leadIndex]!.name;
  return { name, leadIndex, members };
}
