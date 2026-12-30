import type { Point } from './model.ts';

interface Routes {
  route(start: Point, end: Point): Point[];
  passable(point: Point): boolean;
}
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
// The two benches fill alternately so the first pair faces each other.
export function bench(x: number, index: number, plaza: boolean): Point {
  const lane = [0, -1, 1][Math.floor(index / 2)];
  return { x: x + lane * (plaza ? 51 : 32), y: plaza ? (index % 2 ? 246 : 153) : index % 2 ? 116 : 69 };
}
export function meetingPath(plan: Routes, plaza: boolean, hub: number, index: number, desk?: Point) {
  const chair = bench(hub, index, plaza);
  // On other floors employees arrive from the elevator, never from a
  // different company's seat with the same role ID.
  const door = plaza ? { x: hub, y: 693 } : { x: 320, y: 284 };
  const origin = desk ? { x: desk.x, y: desk.y - (plaza ? 9 : 6) } : door;
  const exit = desk ? { x: desk.x, y: desk.y + (plaza ? 17 : 13) } : door;
  const points = [origin];
  if (desk) points.push(exit);
  const route = plan.route(exit, chair);
  if (route.length) points.push(...route);
  const total = points.slice(1).reduce((length, p, i) => length + distance(points[i], p), 0);
  function position(offset: number) {
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1],
        next = points[i],
        length = distance(prev, next);
      if (length > 0 && offset < length) {
        const t = Math.max(0, offset / length);
        return { x: prev.x + (next.x - prev.x) * t, y: prev.y + (next.y - prev.y) * t };
      }
      offset -= length;
    }
    return points[points.length - 1];
  }
  return { points, total, position };
}
