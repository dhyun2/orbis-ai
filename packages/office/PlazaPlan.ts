import type { Point, Rect, Tenant, Desk, Suite } from './model.ts';
export type PlazaPlan = ReturnType<typeof plazaPlan>;
import { pairedOffice, roomDefaults } from '@studio/contracts';
import { navigation } from './Path.ts';

const column = 256;
const offsets = [
  [60, 110],
  [196, 110],
  [128, 206],
];
const hall = 390;

export function deskTitle(d: Desk) {
  const name = d.role?.name;
  if (!name || !d.lead || name.endsWith('팀장')) return name;
  return name + (name.endsWith('팀') ? '장' : ' 팀장');
}

// Furniture crossing a column boundary is indexed in both columns.
// Long routes join the first and last columns via the open promenade.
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
    const leaders = new Set(roles.flatMap((r) => (r?.parentId ? [r.parentId] : [])));
    const wings = floor.wings ?? [];
    const size = (2 + wings.length) * column;
    for (let i = 0; i < size; i += column) obstacles.push([]);
    const combined = pairedOffice(floor, roles);
    const rooms = roomLocations(width, wings).map(([x, y], index) => {
      const wide = combined && index === 0 ? combined : null;
      const original = floor.rooms?.[index] ?? roomDefaults(index);
      if (combined && index === 1)
        return { x, y, index, style: { ...original, name: combined.name }, desks: [], hidden: true };
      if (original.removed) return { x, y, index, style: original, desks: [] };
      const style = wide ? { ...original, name: wide.name } : original;
      const span = wide ? 512 : 256;
      const seatIds = wide ? [...wide.members, wide.leadIndex] : offsets.map((_, i) => index * 3 + i);
      const leadIndex = wide?.leadIndex ?? seatIds.find((i) => roles[i] && leaders.has(roles[i]!.id));
      const reflected = y > hall && leadIndex !== undefined;
      const propsY = reflected ? 110 : 206;
      function obstacle(rect: Rect) {
        const first = Math.floor(rect[0] / column),
          last = Math.floor(rect[2] / column);
        for (let j = first; j <= last; j++) obstacles[j].push(rect);
      }
      if (style.left !== 'empty') obstacle([x + 3, y + propsY - 17, x + 45, y + propsY + 8]);
      if (style.right !== 'empty')
        obstacle([x + span - 45, y + propsY - 17, x + span - 3, y + propsY + 8]);
      const seats = seatIds.map((seat, i) => {
        const role = roles[seat] ?? null;
        const lead = seat === leadIndex;
        const slot = leadIndex === undefined ? i : lead ? 2 : i === 2 ? leadIndex % 3 : i;
        const [dx, dy] = wide
          ? lead
            ? [span / 2, 206]
            : [Math.round(((i + 0.5) * span) / wide.members.length), 110]
          : offsets[slot];
        const cx = x + dx,
          cy = y + (reflected ? 316 - dy : dy);
        obstacle([cx - 29, cy - 29, cx + 29, cy + 13]);
        const approach = lead
          ? { x: cx + 42, y: cy + (reflected ? -33 : 40) }
          : wide
            ? { x: cx, y: cy + 44 }
            : { x: cx + (slot === 1 ? -52 : 52), y: cy + 10 };
        const desk = {
          lead,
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
      return { x, y, index, style, desks: seats, reflected, width: span };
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
      const front = desk.lead;
      const towardHall = desk.y > hall ? -1 : 1;
      const d = Math.hypot(p.x - desk.x, (p.y - desk.y - (front ? 22 * towardHall : 10)) * 1.2);
      if (d < best) {
        found = desk;
        best = d;
      }
    }
    return found;
  }
  return { width, height: 752, suites, hubs, desks, origin, nearby, ...promenade(width, obstacles) };
}
