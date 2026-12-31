import {
  check,
  maxWings,
  pairedOffice,
  roomDefaults,
  usableSeat,
  validInterior,
  type Floor,
} from '@studio/contracts';
import type { AgentRole, EngineProject } from './domain.ts';

// An extension appends its upper and lower rooms in storage, regardless of side.
function nearbyRooms(floor: Floor, home: number) {
  const positions = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];
  let left = 0,
    right = 1;
  for (const side of floor.wings) {
    const x = side === 'left' ? --left : ++right;
    positions.push([x, 0], [x, 1]);
  }
  const [x, y] = positions[home];
  const distance = (i: number) =>
    Math.abs(positions[i][0] - x) * 256 + Math.abs(positions[i][1] - y) * 368;
  return floor.rooms.map((_, i) => i).sort((a, b) => distance(a) - distance(b));
}

export function seatMapTeam(p: EngineProject, lead: AgentRole, additions: AgentRole[]): void {
  const shared = p.floors[0];
  check(shared, '공유층이 없습니다.');
  const seated = new Set(p.floors.flatMap((f) => f.seats));
  const leadSeat = shared.seats.indexOf(lead.id);
  check(!seated.has(lead.id) || usableSeat(shared, leadSeat), '팀장의 공유층 자리를 확인하세요.');
  for (const member of additions) {
    check(
      member.parentId === lead.id && member.id !== lead.id && !seated.has(member.id),
      '새 팀원의 소속과 자리를 확인하세요.',
    );
    seated.add(member.id);
  }
  if (leadSeat >= 0 && !additions.length) return;

  // Stage the whole layout so a full shared floor never leaves a partial team.
  const floor = structuredClone(shared);
  const staff = [...p.roles, ...p.custom];
  const team = new Set([lead.id, ...staff.filter((r) => r.parentId === lead.id).map((r) => r.id)]);
  const seats = (room: number) => floor.seats.slice(room * 3, room * 3 + 3);
  const owned = (room: number) => {
    const ids = seats(room);
    return (
      !floor.rooms[room].removed && ids.some(Boolean) && ids.every((id) => id === null || team.has(id))
    );
  };
  const ordered =
    leadSeat < 0 ? floor.rooms.map((_, i) => i) : nearbyRooms(floor, Math.floor(leadSeat / 3));
  const existing = ordered.filter(owned);
  let roomCount = existing.length - (pairedOffice(floor, staff)?.leadIndex === leadSeat ? 1 : 0);

  function claim(home?: number) {
    const order = home === undefined ? ordered : nearbyRooms(floor, home);
    let room = order.find((i) => !floor.rooms[i].removed && seats(i).every((id) => id === null));
    if (room === undefined) {
      check(
        floor.wings.length < maxWings,
        '공유층을 더 확장할 수 없어요. 비어 있는 방을 확보해 주세요.',
      );
      room = floor.rooms.length;
      floor.wings.push('right');
      floor.rooms.push(roomDefaults(room), roomDefaults(room + 1));
      floor.seats.push(null, null, null, null, null, null);
    }
    roomCount++;
    const suffix = roomCount === 1 ? '' : ' ' + roomCount + '실';
    const name =
      lead.name
        .trim()
        .slice(0, 14 - suffix.length)
        .replace(/[\uD800-\uDBFF]$/u, '')
        .trimEnd() + suffix;
    floor.rooms[room].name = name;
    check(validInterior(floor.rooms[room]), '팀의 방 이름을 확인하세요.');
    return room;
  }
  const home = leadSeat < 0 ? claim() : Math.floor(leadSeat / 3);
  if (leadSeat < 0) {
    floor.seats[home * 3 + 2] = lead.id;
    existing.unshift(home);
  }
  const free = (room: number) =>
    [0, 1, 2].map((i) => room * 3 + i).filter((i) => floor.seats[i] === null);
  const available = existing.flatMap(free);
  for (const member of additions) {
    if (!available.length) available.push(...free(claim(home)));
    floor.seats[available.shift()!] = member.id;
  }
  floor.revision = (shared.revision ?? 0) + 1;
  Object.assign(shared, floor);
}
