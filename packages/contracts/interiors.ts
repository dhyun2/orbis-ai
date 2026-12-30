import type { Interior, Floor } from './domain.ts';
// Room order is also seat order, independent of extension direction.
export const maxWings = 6;
export const wingWidth = 184;
export const roomThemes = {
  forest: ['숲속 온실', '#44866d', '#afe5b1'],
  sunset: ['살구 노을', '#b46045', '#ffc281'],
  lilac: ['라일락', '#805599', '#d4b2f8'],
  ocean: ['바다 유리', '#296f9c', '#8cdbef'],
  library: ['한옥 서재', '#7e4739', '#edaf55'],
  midnight: ['한밤의 별', '#383571', '#9699ed'],
};
export const floorFinishes = { wood: '꿀빛 원목', tile: '타일', walnut: '호두나무', birch: '자작나무' };
export const furniture = {
  plant: '화분',
  shelf: '책장',
  arcade: '게임기',
  vending: '자판기',
  lamp: '조명',
  cat: '고양이',
  empty: '비우기',
};
const defaultStyles: Interior['theme'][] = ['forest', 'sunset', 'lilac', 'ocean'];
export function roomDefaults(index: number, level = 0): Interior {
  return {
    name: '작업실 ' + (index + 1),
    theme: defaultStyles[(index + level) % defaultStyles.length],
    floor: 'wood',
    accent: '',
    left: index % 2 ? 'shelf' : 'plant',
    right: index % 2 ? 'plant' : 'shelf',
    rug: true,
  };
}
export function writerRooms(): Interior[] {
  const rooms: [string, Interior['theme'], Interior['floor'], Interior['left'], Interior['right']][] = [
    ['집필실', 'library', 'walnut', 'lamp', 'shelf'],
    ['독서실', 'forest', 'birch', 'shelf', 'cat'],
    ['자료실', 'midnight', 'walnut', 'shelf', 'lamp'],
    ['찻집', 'sunset', 'wood', 'plant', 'cat'],
  ];
  return rooms.map(([name, theme, floor, left, right]) => ({
    name,
    theme,
    floor,
    left,
    right,
    rug: true,
    accent: '',
  }));
}
export function validInterior(input: unknown): input is Interior {
  const r = input as Partial<Interior> | null;
  const listed = (choices: object, value: unknown) =>
    typeof value === 'string' && Object.hasOwn(choices, value);
  const accent = r?.accent ?? '';
  return (
    (accent === '' || (typeof accent === 'string' && /^#[0-9a-f]{6}$/i.test(accent))) &&
    !!r &&
    typeof r.name === 'string' &&
    r.name.trim().length > 0 &&
    r.name.length <= 14 &&
    !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(r.name) &&
    typeof r.rug === 'boolean' &&
    listed(roomThemes, r.theme) &&
    listed(floorFinishes, r.floor) &&
    listed(furniture, r.left) &&
    listed(furniture, r.right)
  );
}

// A room can be returned to the shared floor without renumbering anyone else's desk.
export function usableSeat(floor: Pick<Floor, 'seats' | 'rooms'>, index: number) {
  return (
    Number.isInteger(index) &&
    index >= 0 &&
    index < (floor?.seats.length ?? 0) &&
    !floor.rooms?.[Math.floor(index / 3)]?.removed
  );
}

// The editor previews exactly the move list the engine will recheck on save.
// Prefer this floor, then existing floors in order. Null means a new floor.
export function roomMoves(floors: Floor[], source: Floor, index: number) {
  const occupants = source.seats.slice(index * 3, index * 3 + 3).filter((id) => id !== null);
  const slots: { floorId: string; index: number }[] = [];
  for (const floor of [source, ...floors.filter((f) => f.id !== source.id)]) {
    for (let i = 0; i < floor.seats.length && slots.length < occupants.length; i++) {
      if (floor.id === source.id && Math.floor(i / 3) === index) continue;
      if (floor.seats[i] === null && usableSeat(floor, i)) slots.push({ floorId: floor.id, index: i });
    }
  }
  return occupants.map((id, i) => ({
    id,
    ...(slots[i] || { floorId: null, index: i - slots.length }),
  }));
}

export function removableWing(rooms: readonly Interior[], index: number) {
  const first = index - (index % 2);
  return first >= 4 && !!rooms[first]?.removed && !!rooms[first + 1]?.removed;
}
