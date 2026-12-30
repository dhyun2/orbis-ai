// A full cycle is two footfalls. Quantizing the phase keeps the sprites crisp
// while actual map displacement keeps their feet still when a wall blocks them.
type Walker = HTMLElement | SVGElement;
interface Stride {
  phase: number;
  heading: 'up' | 'down' | 'left' | 'right';
  frame: number;
}
const strides = new WeakMap<Walker, Stride>();

export function advanceStride(
  previous: Stride | undefined,
  dx: number,
  dy: number,
  stepLength = 28,
): Stride | undefined {
  const distance = Math.hypot(dx, dy);
  if (!Number.isFinite(distance) || !distance || !(stepLength > 0)) return;
  const phase = ((previous?.phase ?? 0) + distance / (2 * stepLength)) % 1;
  const heading = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
  return { phase, heading, frame: Math.floor(phase * 8) };
}

export function resetStride(node: Walker) {
  if (!strides.delete(node)) return;
  delete node.dataset.stride;
  delete node.dataset.heading;
  node.classList.remove('walking');
}

export function updateStride(node: Walker, dx: number, dy: number, stepLength = 28) {
  const previous = strides.get(node);
  const next = advanceStride(previous, dx, dy, stepLength);
  if (!next) return resetStride(node);
  strides.set(node, next);
  if (!previous) node.classList.add('walking');
  if (previous?.heading !== next.heading) node.dataset.heading = next.heading;
  if (previous?.frame !== next.frame) node.dataset.stride = String(next.frame);
}
