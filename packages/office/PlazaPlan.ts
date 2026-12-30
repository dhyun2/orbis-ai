import type { Point, Rect, Tenant, Desk, Suite } from './model.ts';
export type PlazaPlan = ReturnType<typeof plazaPlan>;
import { roomDefaults } from '@studio/contracts';
import { navigation } from './Path.ts';

const column = 256;
const offsets = [
  [60, 110],
  [196, 110],
  [128, 206],
];
const hall = 390;

// A column's furniture never reaches its side edges. Only the first and last
// columns of a long walk need pathfinding, joined by the open promenade.
function promenade(width: number, obstacles: Rect[][]) {
  const columns = new Map<string, ReturnType<typeof navigation>>();
  const at = (x: number) => Math.floor(Math.max(12, Math.min(width - 12, x)) / column);
  function region(first: number, last = first) {
    const key = first + ',' + last;
    if (!columns.has(key)) {
      const bounds: Rect = [
        Math.max(12, first * column),
        92,
        Math.min(width - 12, (last + 1) * column),
        742,
      ];
      columns.set(key, navigation(bounds, obstacles.slice(first, last + 1).flat()));
    }
    return columns.get(key)!;
  }
  function passable(p: Point) {
    return Number.isFinite(p?.x) && Number.isFinite(p?.y) && region(at(p.x)).passable(p);
  }
  function route(start: Point, end: Point) {
    if (!passable(start) || !Number.isFinite(end?.x) || !Number.isFinite(end?.y)) return [];
    const a = at(start.x),
      b = at(end.x);
    if (Math.abs(a - b) <= 1) return region(Math.min(a, b), Math.max(a, b)).route(start, end);
    const from = start.y >= 340 && start.y <= 436 ? start : { x: start.x, y: hall };
    const to = {
      x: Math.max(12, Math.min(width - 12, end.x)),
      y: end.y >= 340 && end.y <= 436 ? end.y : hall,
    };
    const path = region(a).route(start, from);
    path.push(to, ...region(b).route(to, end));
    return path;
  }
  return { passable, route };
}

function roomLocations(x: number, wings: readonly string[]) {
  let left = x + column * wings.filter((side) => side === 'left').length;
  let right = left + column;
  const locations = [
    [left, 68],
    [right, 68],
    [left, 436],
    [right, 436],
  ];
  for (const side of wings) {
    if (side === 'left') left -= column;
    else right += column;
    const px = side === 'left' ? left : right;
    locations.push([px, 68], [px, 436]);
  }
  return locations;
}

export function plazaPlan(tenants: Tenant[]) {
  const hubs: { x: number }[] = [],
    suites: Suite[] = [],
    desks: Desk[] = [],
    obstacles: Rect[][] = [];
  let width = 0;
  function hub() {
    hubs.push({ x: width });
    obstacles.push([
      [width + 52, 154, width + 204, 234],
      [width + 45, 510, width + 211, 642],
    ]);
    width += column;
  }
  for (const tenant of tenants) {
    if (suites.length) hub();
    const { floor, roles, projectId } = tenant;
    const wings = floor.wings ?? [];
    const size = (2 + wings.length) * column;
    for (let i = 0; i < size; i += column) obstacles.push([]);
    const rooms = roomLocations(width, wings).map(([x, y], index) => {
      const style = floor.rooms?.[index] ?? roomDefaults(index);
      if (style.removed) return { x, y, index, style, desks: [] };
      const walls = obstacles[x / column];
      if (style.left !== 'empty') walls.push([x + 3, y + 189, x + 45, y + 214]);
      if (style.right !== 'empty') walls.push([x + 211, y + 189, x + 253, y + 214]);
      const seats = offsets.map(([dx, dy], i) => {
        const seat = index * 3 + i,
          role = roles[seat] ?? null;
        const cx = x + dx,
          cy = y + dy;
        walls.push([cx - 29, cy - 29, cx + 29, cy + 13]);
        const approach = { x: cx + (i === 1 ? -52 : 52), y: cy + 10 };
        const desk = {
          key: projectId + '/' + seat,
          x: cx,
          y: cy,
          index: seat,
          projectId,
          role,
          occupied: !!role,
          approach,
        };
        desks.push(desk);
        return desk;
      });
      return { x, y, index, style, desks: seats };
    });
    suites.push({ ...tenant, x: width, width: size, rooms });
    width += size;
  }
  if (!hubs.length) hub();
  const origin = { x: hubs[0].x + 128, y: hall };
  function nearby(p: Point) {
    let found,
      best = 56;
    for (const desk of desks) {
      const d = Math.hypot(p.x - desk.x, (p.y - desk.y - 10) * 1.2);
      if (d < best) {
        found = desk;
        best = d;
      }
    }
    return found;
  }
  return { width, height: 752, suites, hubs, desks, origin, nearby, ...promenade(width, obstacles) };
}
