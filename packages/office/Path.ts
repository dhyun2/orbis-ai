import type { Slot, Rect, Point } from './model.ts';
import { maxWings, wingWidth } from '@studio/contracts';

const seats = [
  [48, 56],
  [144, 56],
  [96, 97],
];
export interface FloorPlan extends ReturnType<typeof navigation> {
  rooms: Slot[];
  desks: Slot[];
  left: number;
  right: number;
}
const plans = new Map<string, FloorPlan>();
const paths = new Map<string, ReturnType<typeof navigation>>();

// Keep the original coordinates and seat indices even when adding rooms to the left.
export function floorPlan(
  wings: readonly string[] = [],
  interiors: readonly { removed?: boolean }[] = [],
): FloorPlan {
  if (interiors.some((room) => room.removed)) {
    const base = floorPlan(wings);
    const desks = base.desks.filter((d) => !interiors[Math.floor(d.index / 3)]?.removed);
    const { left, right, rooms } = base;
    const opened = rooms.filter((r) => r.y > 100 && interiors[r.index]?.removed).map((r) => r.x + 96);
    return {
      ...base,
      desks,
      ...navigation([51 + left, 54, 589 + right, 297], obstacles(desks, left, right, opened)),
    };
  }
  if (
    !Array.isArray(wings) ||
    wings.length > maxWings ||
    Array.from(wings).some((side) => side !== 'left' && side !== 'right')
  )
    throw new RangeError('사무실 확장 방향을 확인하세요.');
  const key = wings.join();
  if (plans.has(key)) return plans.get(key)!;
  let left = 0,
    right = 0;
  const rooms: Slot[] = [];
  const add = (x: number, y: number) => rooms.push({ x, y, index: rooms.length });
  for (const y of [24, 174]) {
    add(40, y);
    add(408, y);
  }
  for (const side of wings) {
    if (side === 'left') left -= wingWidth;
    else right += wingWidth;
    const x = side === 'left' ? 40 + left : 408 + right;
    add(x, 24);
    add(x, 174);
  }
  const desks = rooms.flatMap(({ x, y, index }) =>
    seats.map(([dx, dy], i) => ({ x: x + dx, y: y + dy, index: index * 3 + i })),
  );
  // The order determines seat IDs, but all orders of the same width share path geometry.
  const shape = left + ',' + right;
  if (!paths.has(shape)) {
    const floor: Rect = [51 + left, 54, 589 + right, 297];
    paths.set(shape, navigation(floor, obstacles(desks, left, right)));
  }
  const plan = { rooms, desks, left, right, ...paths.get(shape)! };
  plans.set(key, plan);
  return plan;
}

function obstacles(desks: Slot[], left: number, right: number, opened: number[] = []): Rect[] {
  const walls: Rect[] = [
    ...desks.map(({ x, y }): Rect => [x - 23, y - 24, x + 23, y + 10]),
    [269, 70, 371, 111],
    [252, 238, 293, 267],
    [347, 238, 388, 267],
  ];
  function divider(x: number, width: number) {
    walls.push([x, 54, x + width, 141], [x, 176, x + width, 297]);
  }
  divider(232, 7);
  divider(401, 7);
  for (let dx = 0; dx > left; dx -= wingWidth) divider(40 + dx, 8);
  for (let dx = 0; dx < right; dx += wingWidth) divider(592 + dx, 8);

  // One opening per column, including the lounge. Both doorway edges are walkable.
  const edge = 1e-9;
  let start = 51 + left;
  for (let x = 136 + left; x <= 504 + right; x += wingWidth) {
    const gap = opened.includes(x) ? 88 : 24;
    if (start < x - gap) walls.push([start, 176, x - gap - edge, 200]);
    start = x + gap + edge;
  }
  if (start <= 589 + right) walls.push([start, 176, 589 + right, 200]);
  return walls;
}

const inside = ({ x, y }: Point, box: Rect) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3];
const finite = (p: Point) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function navigation(floor: Rect, walls: Rect[]) {
  function passable(point: Point) {
    return finite(point) && inside(point, floor) && !walls.some((wall) => inside(point, wall));
  }

  // Check the whole segment. Sampling only waypoints can skip a wall corner.
  function visible(a: Point, b: Point) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const x0 = Math.min(a.x, b.x),
      x1 = Math.max(a.x, b.x),
      y0 = Math.min(a.y, b.y),
      y1 = Math.max(a.y, b.y);
    for (const wall of walls) {
      if (x1 < wall[0] || x0 > wall[2] || y1 < wall[1] || y0 > wall[3]) continue;
      const [left, top, right, bottom] = wall;
      if (!dx || !dy) return false;
      const enterX = ((dx > 0 ? left : right) - a.x) / dx,
        leaveX = ((dx > 0 ? right : left) - a.x) / dx;
      const enterY = ((dy > 0 ? top : bottom) - a.y) / dy,
        leaveY = ((dy > 0 ? bottom : top) - a.y) / dy;
      if (Math.max(enterX, enterY) <= Math.min(leaveX, leaveY)) return false;
    }
    return true;
  }

  const corners: Point[] = [],
    xs = new Set<number>(),
    ys = new Set<number>();
  for (const [l, t, r, b] of walls) {
    for (const x of [Math.ceil(l) - 1, Math.floor(r) + 1]) {
      xs.add(x);
      for (const y of [Math.ceil(t) - 1, Math.floor(b) + 1]) {
        ys.add(y);
        if (passable({ x, y })) corners.push({ x, y });
      }
    }
  }

  function nearest(end: Point, start: Point) {
    const [l, t, r, b] = floor;
    const point = { x: Math.max(l, Math.min(r, end.x)), y: Math.max(t, Math.min(b, end.y)) };
    if (passable(point)) return point;
    // Include intersections of edges from different walls at T-junctions.
    let best,
      cost = Infinity;
    for (const x of [point.x, ...xs])
      for (const y of [point.y, ...ys]) {
        const p = { x, y };
        const d = distance(point, p);
        if (d > cost || !passable(p)) continue;
        if (best && d === cost && distance(start, best) <= distance(start, p)) continue;
        best = p;
        cost = d;
      }
    return best;
  }

  // Only build the visibility graph when a click actually needs a detour.
  const weight = (a: Point, b: Point) => (visible(a, b) ? distance(a, b) : Infinity);
  let graph: Float64Array[] | undefined;
  function buildGraph() {
    const graph = corners.map(() => new Float64Array(corners.length));
    for (let i = 0; i < corners.length; i++)
      for (let j = 0; j < i; j++) graph[i][j] = graph[j][i] = weight(corners[i], corners[j]);
    return graph;
  }

  function route(start: Point, end: Point): Point[] {
    if (!passable(start) || !finite(end)) return [];
    const goal = nearest(end, start);
    if (!goal || !distance(start, goal)) return [];
    if (visible(start, goal)) return [goal];

    graph ??= buildGraph();
    // Dijkstra over unobstructed straight walks between safe corner pixels.
    const points = [...corners, goal],
      last = corners.length;
    const costs = points.map((p) => weight(start, p));
    const seen = new Set<number>();
    const prev = new Int32Array(points.length).fill(-1);
    while (true) {
      let i = -1;
      for (let j = 0; j < points.length; j++) {
        if (!seen.has(j) && costs[j] < (i < 0 ? Infinity : costs[i])) i = j;
      }
      if (i < 0) return [];
      if (i === last) break;
      seen.add(i);
      for (let j = 0; j <= last; j++) {
        const cost = costs[i] + (j === last ? weight(points[i], goal) : graph[i][j]);
        if (cost < costs[j]) {
          costs[j] = cost;
          prev[j] = i;
        }
      }
    }
    const path = [];
    for (let i = last; i !== -1; i = prev[i]) path.push({ ...points[i] });
    return path.reverse();
  }

  return { route, passable };
}

export const { desks, passable, route } = floorPlan();
