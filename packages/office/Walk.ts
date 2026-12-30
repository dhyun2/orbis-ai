import type { WorldPoint } from './model.ts';
const columns = [-16, -10, -4, 4, 10, 16];
export const desks3D = [-5, 5].flatMap((z, row) =>
  columns.map((x, col) => ({ x, z, index: row * columns.length + col })),
);

export const lift = { x: -16, z: -8.3 };
export const meeting = { x: 0, z: -8.3 };
export const floor = { left: -17.9, right: 17.9, back: -8.5, front: 11 };
export const approach = ({ x, z }: WorldPoint) => ({ x: x - Math.sign(x) * 1.78, z: z + 4.65 });
export function walkPlan(positions: WorldPoint[]) {
  const blocks = positions.map(({ x, z }) => ({
    left: x - 2.32,
    right: x + 2.32,
    back: z - 1.3,
    front: z + 2.6,
  }));
  const inside = (x: number, z: number, r: typeof floor) =>
    x >= r.left && x <= r.right && z >= r.back && z <= r.front;
  const distance2 = (a: WorldPoint, b: WorldPoint) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

  function clear(x: number, z: number) {
    return (
      Number.isFinite(x) &&
      Number.isFinite(z) &&
      inside(x, z, floor) &&
      !blocks.some((r) => inside(x, z, r))
    );
  }

  // Both endpoints are on the floor. Check the entire segment, including corner grazes.
  function visible(a: WorldPoint, b: WorldPoint) {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    return !blocks.some(({ left, right, back, front }) => {
      if (
        Math.max(a.x, b.x) < left ||
        Math.min(a.x, b.x) > right ||
        Math.max(a.z, b.z) < back ||
        Math.min(a.z, b.z) > front
      )
        return false;
      if (!dx || !dz) return true;
      const x1 = (left - a.x) / dx,
        x2 = (right - a.x) / dx;
      const z1 = (back - a.z) / dz,
        z2 = (front - a.z) / dz;
      return (
        Math.max(Math.min(x1, x2), Math.min(z1, z2)) <=
        Math.min(Math.max(x1, x2), Math.max(z1, z2)) + 1e-10
      );
    });
  }

  // Leave the destination off-grid so a click on open floor lands exactly where requested.
  function destination({ x, z }: WorldPoint) {
    x = Math.min(floor.right, Math.max(floor.left, x));
    z = Math.min(floor.front, Math.max(floor.back, z));
    const wall = blocks.find((r) => inside(x, z, r));
    if (!wall) return { x, z };
    const sides = [
      { x: wall.left - 0.01, z },
      { x: wall.right + 0.01, z },
      { x, z: wall.back - 0.01 },
      { x, z: wall.front + 0.01 },
    ];
    return sides
      .filter((p) => clear(p.x, p.z))
      .sort((a, b) => distance2(a, { x, z }) - distance2(b, { x, z }))[0];
  }

  // Every aisle is wider than a 0.2 cell and all walls are thicker than one step.
  const scale = 5;
  const left = Math.ceil(floor.left * scale),
    back = Math.ceil(floor.back * scale);
  const width = Math.floor(floor.right * scale) - left + 1;
  const height = Math.floor(floor.front * scale) - back + 1;
  const cells = Array.from({ length: width * height }, (_, i) => {
    const x = (left + (i % width)) / scale,
      z = (back + Math.floor(i / width)) / scale;
    return clear(x, z) ? { x, z } : null;
  });

  function nearest(p: WorldPoint) {
    let index = -1,
      best = Infinity;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      if (!cell) continue;
      const d = distance2(p, cell);
      if (d < best && visible(p, cell)) {
        best = d;
        index = i;
      }
    }
    return index;
  }

  // Return targets in walking order, excluding the current position.
  function route(from: WorldPoint, dest: WorldPoint): WorldPoint[] {
    if (!clear(from?.x, from?.z) || !Number.isFinite(dest?.x) || !Number.isFinite(dest?.z)) return [];
    const end = destination(dest);
    if (!end || !distance2(from, end)) return [];
    if (visible(from, end)) return [end];

    const start = nearest(from),
      goal = nearest(end);
    if (start < 0 || goal < 0) return [];
    const next = new Int32Array(cells.length).fill(-1);
    next[goal] = goal;
    const queue = [goal];
    for (let head = 0; head < queue.length && next[start] < 0; head++) {
      const i = queue[head],
        col = i % width;
      for (const j of [col ? i - 1 : -1, col < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (cells[j] && next[j] === -1) {
          next[j] = i;
          queue.push(j);
        }
      }
    }
    if (next[start] === -1) return [];
    const walk = [];
    for (let i = start; i !== goal; i = next[i]) walk.push(cells[i]!);
    walk.push(cells[goal]!, end);
    const result: WorldPoint[] = [];
    for (let i = 0; i < walk.length;) {
      let j = walk.length - 1;
      const last = result.at(-1) ?? from;
      while (j > i && !visible(last, walk[j])) j--;
      if (distance2(last, walk[j])) result.push({ ...walk[j] });
      i = j + 1;
    }
    return result;
  }

  return { clear, route };
}
export const { clear, route } = walkPlan(desks3D);
