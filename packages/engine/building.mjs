import { randomUUID } from 'node:crypto';
import {
  check,
  desksPerFloor,
  maxWings,
  roomDefaults,
  usableSeat,
  roomMoves,
  removableWing,
  validInterior,
  validLook,
  defaultLook,
  randomLook,
} from '@studio/contracts';

function floor(name, level) {
  return {
    id: randomUUID(),
    name,
    seats: Array(desksPerFloor).fill(null),
    wings: [],
    rooms: Array.from({ length: desksPerFloor / 3 }, (_, i) => roomDefaults(i, level)),
  };
}

function nextFloor(p) {
  let index = p.floors.length;
  let name = ['구름 사무실', '별빛 연구실', '노을 작업실'][index] || '사무실 ' + (index + 1);
  while (p.floors.some((f) => f.name === name)) name = '사무실 ' + ++index;
  const target = floor(name, p.floors.length);
  p.floors.push(target);
  return target;
}

const vacancy = (f) => f.seats.findIndex((id, i) => id === null && usableSeat(f, i));

// Reconcile imported role definitions by ID, never by array position.
export function furnish(p, previous = []) {
  const roles = [...p.roles, ...p.custom];
  const pending = new Set(roles.map((r) => r.id));
  const known = new Map(previous.map((r) => [r.id, r.look]));
  // A role inserted at the start of a reloaded roster must respect existing colors too.
  const styled = roles
    .filter((r) => validLook(known.get(r.id) || r.look))
    .map((r) => ({ look: known.get(r.id) || r.look }));
  p.floors ??= [];
  for (const [level, f] of p.floors.entries()) {
    f.wings ??= [];
    f.rooms ??= Array.from({ length: f.seats.length / 3 }, (_, i) => roomDefaults(i, level));
    f.seats = f.seats.map((id, i) => (usableSeat(f, i) && pending.delete(id) ? id : null));
  }
  for (const role of roles) {
    const saved = known.get(role.id) || role.look;
    if (validLook(saved)) role.look = saved;
    else {
      const base = defaultLook(role.id);
      role.look =
        !role.custom &&
        base.color !== defaultLook('director').color &&
        !styled.some((r) => r.look.color.toLowerCase() === base.color)
          ? base
          : randomLook(styled);
      styled.push(role);
    }
    if (!pending.has(role.id)) continue;
    const target = p.floors.find((f) => vacancy(f) !== -1) ?? nextFloor(p);
    target.seats[vacancy(target)] = role.id;
  }
}

function editRoom(p, d, dest) {
  const { index, op } = d;
  check(
    dest && Number.isInteger(index) && index >= 0 && index < dest.rooms.length,
    '다시 방을 선택하세요.',
  );
  check((dest.revision ?? 0) === d.revision, '배치가 바뀌었습니다. 다시 열어 주세요.');
  const room = dest.rooms[index];
  if (op === 'remove') {
    check(!room.removed, '이미 삭제한 방입니다.');
    const moves = roomMoves(p.floors, dest, index);
    check(
      Array.isArray(d.moves) &&
        moves.length === d.moves.length &&
        moves.every(
          (m, i) =>
            m.id === d.moves[i]?.id && m.floorId === d.moves[i].floorId && m.index === d.moves[i].index,
        ),
      '좌석 배치가 바뀌었습니다. 이동할 자리를 다시 확인하세요.',
    );
    const extra = moves.some((m) => m.floorId === null) ? nextFloor(p) : null;
    for (const move of moves) {
      const to = move.floorId === null ? extra : p.floors.find((f) => f.id === move.floorId);
      to.seats[move.index] = move.id;
    }
    dest.seats.fill(null, index * 3, index * 3 + 3);
    room.removed = true;
  } else if (op === 'restore') {
    check(room.removed, '빈 구역을 선택하세요.');
    if (d.fresh === true) dest.rooms[index] = roomDefaults(index, p.floors.indexOf(dest));
    else delete room.removed;
  } else {
    check(
      op === 'shrink' && removableWing(dest.rooms, index),
      '추가한 구역의 위아래 방을 모두 비워 주세요.',
    );
    const first = index - (index % 2);
    check(
      dest.seats.slice(first * 3, first * 3 + 6).every((id) => id === null),
      '이 구역에 직원이 있습니다.',
    );
    dest.rooms.splice(first, 2);
    dest.seats.splice(first * 3, 6);
    dest.wings.splice((first - 4) / 2, 1);
  }
  dest.revision = d.revision + 1;
  return dest.id;
}

export function configureBuilding(p, d) {
  const role = [...p.roles, ...p.custom].find((r) => r.id === d.roleId);
  if (d.action === 'look') {
    check(role && validLook(d.look), '캐릭터와 옷 색상을 확인하세요.');
    const { animal, outfit, color } = d.look;
    role.look = { animal, outfit, color };
    return role.id;
  }
  const dest = p.floors.find((f) => f.id === d.floorId);
  if (d.action === 'floor' || d.action === 'renameFloor') {
    check(
      typeof d.name === 'string' && d.name.trim() && d.name.length <= 20 && !d.name.includes('\0'),
      '사무실 이름을 20자 이내로 입력하세요.',
    );
    const name = d.name.trim();
    check(
      !p.floors.some((f) => f.name === name && (d.action === 'floor' || f !== dest)),
      '이미 있는 사무실 이름입니다.',
    );
    if (d.action === 'floor') {
      const next = floor(name, p.floors.length);
      p.floors.push(next);
      return next.id;
    }
    check(dest, '층을 선택하세요.');
    dest.name = name;
    return dest.id;
  }
  if (d.action === 'editRoom') return editRoom(p, d, dest);
  if (d.action === 'decorate' || d.action === 'extend') {
    check(dest, '층을 선택하세요.');
    check((dest.revision ?? 0) === d.revision, '배치가 바뀌었습니다. 다시 열어 주세요.');
    const add = d.action === 'extend' ? d.add : [];
    check(
      Array.isArray(add) &&
        (d.action === 'decorate' || add.length > 0) &&
        dest.wings.length + add.length <= maxWings &&
        Array.from(add).every((side) => side === 'left' || side === 'right'),
      '확장 방향과 남은 공간을 확인하세요.',
    );
    check(
      Array.isArray(d.rooms) &&
        d.rooms.length === dest.rooms.length + add.length * 2 &&
        Array.from(d.rooms).every(validInterior),
      '방 이름과 꾸미기 항목을 확인하세요.',
    );
    const rooms = d.rooms.map(({ name, theme, floor, left, right, rug, accent }, i) =>
      dest.rooms[i]?.removed
        ? dest.rooms[i]
        : {
            name: name.trim(),
            theme,
            floor,
            left,
            right,
            rug,
            accent: accent ?? '',
          },
    );
    dest.rooms = rooms;
    dest.wings.push(...add);
    dest.seats.push(...Array(add.length * 6).fill(null));
    dest.revision = d.revision + 1;
    return dest.id;
  }
  const origin = p.floors.find((f) => f.seats.includes(role?.id));
  check(role && origin && usableSeat(dest, d.index), '직원과 좌석을 다시 확인하세요.');
  const from = origin.seats.indexOf(role.id);
  const occupant = dest.seats[d.index];
  check(d.occupant === occupant, '좌석이 변경되었습니다. 현재 배치를 다시 확인하세요.');
  origin.seats[from] = occupant;
  dest.seats[d.index] = role.id;
  return dest.id;
}
