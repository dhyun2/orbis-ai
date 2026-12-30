// The garden is painted once, at native pixel resolution. A fixed seed keeps the
// individual leaf clusters and flowers in place when returning to the office.
import { wingWidth } from '@studio/contracts';

const outline = '#393853',
  grass = '#9bce86';
const maple = ['#2e6655', '#378759', '#55a95c', '#83c85e', '#b3dd73', '#def09b'];
const willow = ['#2d5d58', '#337968', '#419d74', '#65c58b', '#94df97', '#cbef9d'];
const cherry = ['#824666', '#b85b78', '#dc7591', '#f69bb0', '#ffbfca', '#ffe5d8'];
const lime = ['#456947', '#659244', '#86ae49', '#adc958', '#cfe572', '#f4ef96'];
const flowers = ['#fff7cc', '#ff8b92', '#ffdd71', '#d3b5f2', '#fff4e9'];

function paint(ctx: CanvasRenderingContext2D, seed: number) {
  let state = seed;
  function pick(n: number) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  }
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const dot = (x: number, y: number, c: string) => rect(x, y, 1, 1, c);
  function oval(x: number, y: number, rx: number, ry: number, c: string) {
    for (let i = -ry; i <= ry; i++) {
      const r = Math.round(rx * Math.sqrt(1 - (i / (ry + 0.26)) ** 2));
      rect(x - r, y + i, 2 * r + 1, 1, c);
    }
  }
  function sprig(x: number, y: number) {
    const shade = pick(2) ? '#5eae72' : '#75b475';
    rect(x - 2, y, 5, 1, '#8dc37d');
    rect(x - 1, y - 1, 1, 2, shade);
    dot(x - 2, y - 2, shade);
    rect(x + 1, y - 2, 1, 2, shade);
    dot(x + 2, y - 3, '#dbed95');
    dot(x, y - 2, '#e0ed91');
  }
  function flower(x: number, y: number, color: string) {
    rect(x - 2, y, 5, 1, '#71b079');
    rect(x, y - 3, 1, 4, '#397e60');
    dot(x + 1, y - 1, '#4f9652');
    dot(x - 1, y - 1, '#327858');
    dot(x + 2, y - 2, '#ccdc70');
    rect(x - 1, y - 3, 3, 1, '#c46066');
    rect(x - 1, y - 4, 3, 1, color);
    rect(x, y - 5, 1, 3, color);
    dot(x, y - 4, '#eea046');
  }
  function blooms(x: number, y: number, n = 5, color = flowers[pick(flowers.length)]) {
    for (let i = 0; i < n; i++) flower(x + pick(15) - 7, y + pick(7) - 3, color);
  }
  function lawn(x: number, y: number, w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    rect(x, y, w, h, grass);
    const area = w * h;
    for (let i = 0; i < area / 310; i++) {
      const ax = x + pick(w),
        ay = y + pick(h);
      const c = pick(2) ? '#a5d789' : '#91c982';
      oval(ax, ay, 4 + pick(9), 2 + pick(4), c);
      oval(ax + 6, ay - 3, 5, 2, c);
      rect(ax - 10, ay + 2, 4, 1, c);
    }
    for (let i = 0; i < area / 16; i++) {
      const px = x + pick(w),
        py = y + pick(h);
      rect(px, py, 1 + pick(3), 1, ['#86c27e', '#b5df8b', '#c4e390', '#80bf77'][pick(4)]);
    }
    for (let i = 0; i < area / 86; i++) sprig(x + pick(w), y + pick(h));
    for (let i = 0; i < area / 640; i++) blooms(x + pick(w), y + pick(h), 3 + pick(4));
  }

  // Overlapping lobes share one silhouette. Short stepped flecks break up
  // their lit edges, with a darker band on the underside of every branch.
  function canopy(x: number, y: number, r: number, tone: string[], outlineOnly = false) {
    if (outlineOnly) {
      oval(x, y, r + 1, r, outline);
      return;
    }
    oval(x, y, r, r - 1, tone[0]);
    oval(x, y - 1, r - 1, r - 2, tone[1]);
    oval(x - 1, y - 2, r - 2, r - 3, tone[2]);
    oval(x - 2, y - 3, r - 3, r - 4, tone[3]);
    for (let i = 0; i < r * 2; i++) {
      const dx = pick(r * 2 - 1) - r + 1,
        dy = pick(r * 2 - 1) - r + 1;
      if (dx * dx + dy * dy > (r - 1) ** 2) continue;
      const level = dy < -1 ? 3 : dy < 2 ? 2 : 1;
      const c = tone[Math.min(5, level + pick(3))];
      rect(x + dx - 1, y + dy, 2, 1, c);
      if (pick(2)) dot(x + dx, y + dy - 1, c);
      if (pick(4) === 0) dot(x + dx + 1, y + dy - 2, tone[level + 1]);
    }
    rect(x - 3, y - r + 2, 4, 1, tone[4]);
    rect(x - 4, y - r + 3, 2, 1, tone[5]);
    dot(x + 1, y - r + 2, tone[5]);
    rect(x + 2, y + r - 2, 2, 1, tone[1]);
    if (tone === cherry) {
      for (let i = 0; i < 3; i++) {
        const px = x + pick(r + 1) - Math.floor(r / 2),
          py = y - pick(r - 2);
        rect(px - 1, py, 3, 1, '#ffe5dd');
        rect(px, py - 1, 1, 3, '#fff2e5');
        dot(px, py, '#fc967b');
      }
    }
  }
  function crown(lobes: number[][], tone: string[]) {
    for (const [x, y, r] of lobes) canopy(x, y, r, tone, true);
    for (const [x, y, r] of lobes) canopy(x, y, r, tone);
  }
  function bush(x: number, y: number, tone = willow) {
    oval(x + 2, y + 1, 10, 3, '#6ca770');
    oval(x + 1, y, 9, 2, '#497e61');
    crown(
      [
        [x - 5, y - 4, 5],
        [x + 5, y - 4, 5],
        [x, y - 7, 6],
        [x + 1, y - 3, 4],
      ],
      tone,
    );
    if (pick(2)) {
      for (let i = 0; i < 9; i++) {
        const a = x + pick(16) - 8,
          b = y - pick(6) - 3;
        rect(a, b, 2, 1, '#fb8396');
        dot(a, b - 1, '#ffcad2');
      }
    }
  }
  function tree(x: number, y: number, tone = maple) {
    oval(x + 4, y + 1, 15, 5, '#7eb474');
    oval(x + 3, y, 13, 4, '#528c62');
    oval(x + 1, y, 7, 2, '#345e52');
    rect(x - 4, y - 17, 9, 17, outline);
    rect(x - 6, y - 2, 13, 3, outline);
    rect(x - 3, y - 16, 7, 15, '#815047');
    rect(x - 2, y - 10, 2, 9, '#b57049');
    rect(x + 1, y - 8, 1, 8, '#583f49');
    rect(x - 5, y - 2, 3, 2, '#995947');
    rect(x + 2, y - 2, 3, 2, '#65414b');
    rect(x - 5, y - 2, 2, 1, '#efac61');
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        rect(x + sign * (i + 4) - 1, y - 7 - i, 3, 4, outline);
        rect(x + sign * (i + 4), y - 7 - i, 1, 3, '#ab7248');
      }
    }
    const k = pick(3);
    crown(
      [
        [x - 7, y - 13, 7],
        [x + 8, y - 14, 7],
        [x, y - 12, 7],
        [x - 10, y - 19, 6],
        [x + 10, y - 20, 6],
        [x + 3, y - 19, 8],
        [x - 6, y - 24, 7],
        [x + 6, y - 25, 7],
        [x - 1, y - 29 - k, 7],
        [x - 5, y - 19, 6],
        [x + 5, y - 16, 5],
        [x - 2, y - 12, 5],
      ],
      tone,
    );
    if (tone === cherry) {
      for (let i = 0; i < 23; i++) {
        const px = x + pick(37) - 18,
          py = y + pick(13) - 8;
        rect(px, py, 1 + pick(2), 1, pick(2) ? '#ffd0d3' : '#f398ae');
      }
    }
    sprig(x + 6, y + 1);
    sprig(x - 7, y + 1);
  }
  function rock(x: number, y: number) {
    oval(x + 1, y, 8, 2, '#629967');
    rect(x - 6, y - 4, 12, 5, outline);
    rect(x - 4, y - 7, 8, 7, outline);
    rect(x - 2, y - 8, 5, 1, outline);
    rect(x - 5, y - 4, 10, 4, '#777187');
    rect(x - 3, y - 6, 6, 5, '#a0a2a5');
    rect(x - 4, y - 3, 4, 2, '#b9b7b3');
    rect(x - 2, y - 7, 4, 2, '#dad7c4');
    rect(x + 2, y - 3, 3, 2, '#5c6176');
    rect(x - 4, y - 5, 5, 1, '#dae1b3');
    rect(x - 4, y - 7, 3, 1, '#8aaf59');
    sprig(x + 5, y + 2);
  }
  function stream(from = 0, to = 344) {
    for (let y = from; y < to; y++) {
      const x = 15 + Math.round(4 * Math.sin(y / 22) + 2 * Math.sin(y / 9));
      const w = 10 + Math.round(2 * Math.sin(y / 13));
      rect(x - w - 5, y, 2 * w + 11, 1, '#70ae70');
      rect(x - w - 3, y, 2 * w + 7, 1, '#3d655f');
      rect(x - w - 2, y, 2 * w + 5, 1, '#856b61');
      rect(x - w, y, 2 * w + 1, 1, '#448fa9');
      rect(x - w + 1, y, 2 * w - 1, 1, '#78d2c5');
      rect(x - w + 3, y, 2 * w - 6, 1, '#50b8c9');
      rect(x - w + 6, y, w, 1, '#47acc4');
      if (pick(3) === 0)
        rect(x - w + 1 + pick(2 * w - 5), y, 2 + pick(3), 1, pick(2) ? '#9de4dc' : '#6ccacf');
      if (pick(7) === 0) rect(x - w + 1 + pick(2 * w - 4), y, 2, 1, '#edffe1');
      if (pick(3) === 0) dot(x + w + 2, y, '#e0b376');
    }
    for (const y of [36, 117, 159, 227, 292]) {
      const x = 15 + Math.round(4 * Math.sin(y / 22) + 2 * Math.sin(y / 9)) - 4;
      oval(x, y, 4, 2, '#297995');
      oval(x, y - 1, 3, 2, '#85c987');
      rect(x - 2, y - 2, 4, 1, '#cfe886');
      dot(x + 3, y - 1, '#438fa2');
      rect(x + 1, y - 4, 3, 2, '#f4a1b1');
      rect(x + 2, y - 5, 1, 2, '#fff6c8');
      rect(x + 2, y + 4, 5, 1, '#b0ece4');
    }
    for (const y of [172, 190]) {
      rect(0, y, 41, 4, outline);
      rect(0, y + 1, 40, 2, '#986046');
    }
    for (let i = 0; i < 8; i++) {
      const x = i * 5,
        y = 174 + Math.floor(Math.abs(i - 3.5) / 2);
      rect(x, y, 5, 16, outline);
      rect(x, y, 4, 15, i % 2 ? '#c37e4a' : '#d59057');
      rect(x, y, 1, 14, '#ffe1a0');
      rect(x + 2, y + 3 + pick(4), 1, 6, '#ae6845');
      dot(x + 1, y + 2, outline);
    }
    for (const y of [168, 185]) {
      rect(0, y, 40, 4, outline);
      rect(0, y + 1, 40, 1, '#ffe2a4');
      rect(0, y + 2, 40, 1, '#d48a4e');
      for (const x of [1, 17, 33]) {
        rect(x, y - 3, 6, 10, outline);
        rect(x + 1, y - 2, 4, 8, '#926049');
        rect(x + 1, y - 2, 4, 2, '#f2c280');
        rect(x + 1, y, 1, 5, '#d39158');
      }
    }
  }
  function path(to = 344) {
    for (let y = 298; y < to; y++) {
      const middle = 320 + Math.round(5 * Math.sin((y - 307) * 0.13));
      const w = 15 + Math.round(2 * Math.cos(y / 5));
      rect(middle - w - 2, y, w * 2 + 5, 1, '#afc575');
      rect(middle - w, y, w * 2 + 1, 1, '#e3b578');
      rect(middle - w + 2, y, w * 2 - 3, 1, '#f5d497');
      rect(middle + pick(w * 2 - 6) - w + 3, y, 1 + pick(3), 1, pick(2) ? '#e9ba7e' : '#ffe6ab');
      if (pick(2)) dot(middle - w - pick(4), y, '#f5d497');
      if (pick(2)) dot(middle + w + pick(4), y, '#f5d497');
    }
    for (let i = 0; 307 + i * 7 < to; i++) {
      const y = 307 + i * 7,
        x = 320 + Math.round(5 * Math.sin((y - 307) * 0.13)) + (i % 2 ? 3 : -3);
      rect(x - 6, y - 1, 12, 4, '#b4866b');
      rect(x - 7, y, 14, 2, '#b4866b');
      rect(x - 5, y - 2, 10, 4, '#ead3b6');
      rect(x - 6, y - 1, 11, 2, '#ffe8bb');
      rect(x + 3, y, 3, 2, '#d8b090');
    }
  }
  function fence(x: number, y: number, n: number) {
    for (const row of [0, 5]) {
      rect(x, y + row, n * 13, 4, outline);
      rect(x, y + row + 1, n * 13, 1, '#e7b876');
      rect(x, y + row + 2, n * 13, 1, '#af704d');
    }
    for (let i = 0; i <= n; i++) {
      const xx = x + i * 13;
      oval(xx + 2, y + 10, 4, 1, '#679965');
      rect(xx - 2, y - 3, 5, 14, outline);
      rect(xx - 1, y - 4, 3, 1, outline);
      rect(xx - 1, y - 2, 3, 12, '#c77c4b');
      rect(xx - 1, y - 2, 1, 12, '#f7c885');
      rect(xx - 1, y - 3, 3, 2, '#ffdf97');
      dot(xx, y + 1, outline);
      if (i % 2) sprig(xx - 2, y + 11);
    }
  }
  return { lawn, tree, bush, blooms, rock, stream, path, fence, pick };
}

function clip(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
}

function garden(ctx: CanvasRenderingContext2D, left: number, right: number) {
  const width = 640 + right - left;
  // Only foliage overhangs a native tile, blending the outer canopy into the larger lawn.
  clip(ctx, left, 0, width, 344);
  const { lawn, tree, bush, blooms, rock, stream, path, fence, pick } = paint(ctx, 421);
  // The opaque foundation covers the entire centre of the canvas.
  lawn(left, 0, width, 29);
  lawn(left, 304, width, 40);
  lawn(left, 29, 44, 275);
  lawn(right + 596, 29, 44, 275);
  ctx.save();
  ctx.translate(left, 0);
  stream();
  ctx.restore();
  path();
  ctx.restore();
  clip(ctx, left - 18, -34, width + 36, 389);
  for (let x = left + 3; x < right + 665; x += 23)
    tree(x, 9 + pick(10), [maple, willow, lime][pick(3)]);
  for (let x = left; x < right + 666; x += 30)
    tree(x, 29 + pick(7), [cherry, willow, maple, maple, lime][pick(5)]);
  for (let x = left + 32; x < right + 640; x += 21) bush(x, 24 + pick(3));
  ctx.save();
  ctx.translate(left, 0);
  for (const y of [41, 85, 127, 202, 242, 290]) {
    rock(33, y);
    blooms(32, y + 4, 4);
  }
  for (const [x, y, t] of [
    [32, 75, maple],
    [36, 116, cherry],
    [32, 154, willow],
    [35, 237, lime],
    [30, 279, maple],
    [29, 317, cherry],
  ] as const)
    tree(x, y, t);
  for (const y of [58, 95, 140, 172, 247, 304]) bush(0, y, maple);
  for (const y of [98, 154, 225, 284]) rock(2, y);
  ctx.restore();
  ctx.save();
  ctx.translate(right, 0);
  for (let y = 27; y < 325; y += 28) tree(637, y, [willow, maple, lime][pick(3)]);
  for (const [y, t] of [
    [52, cherry],
    [99, maple],
    [136, willow],
    [192, cherry],
    [238, maple],
    [277, lime],
    [319, cherry],
  ] as const) {
    bush(606, y - 33);
    tree(617, y, t);
    blooms(610, y + 4, 6);
    if (y === 52 || y === 136 || y === 238) rock(629, y + 10);
  }
  ctx.restore();
  // Extend the flowerbeds under each wing, leaving the path to the lift in place.
  function flowerbed(x: number) {
    fence(x + 24, 311, 10);
    bush(x + 67, 323);
    bush(x + 113, 326, lime);
    blooms(x + 80, 325, 9, '#ffd8eb');
    blooms(x + 128, 326, 6);
    tree(x + 38, 341, pick(2) ? cherry : maple);
    rock(x + 100, 337);
    tree(x + 159, 343, willow);
  }
  for (let x = left; x < 0; x += wingWidth) flowerbed(x);
  for (let x = 640; x < 640 + right; x += wingWidth) flowerbed(x);
  for (const x of [65, 187, 375, 497]) fence(x, 311, 6);
  for (const x of [48, 112, 151, 209, 263, 355, 417, 482, 547, 595]) {
    bush(x, 322 + pick(8), [maple, willow, lime][pick(3)]);
    blooms(x + 11, 330 + pick(8));
  }
  for (const x of [78, 178, 236, 396, 463, 564]) rock(x, 337);
  for (const x of [94, 145, 255, 434, 536, 586]) blooms(x, 321, 9, '#f9819b');
  for (const [x, t] of [
    [7, willow],
    [53, lime],
    [165, cherry],
    [278, maple],
    [362, cherry],
    [475, maple],
    [589, willow],
    [630, cherry],
  ] as const)
    tree(x, 343, t);
  blooms(302, 324, 8, '#fff6c8');
  blooms(338, 338, 5, '#ef91ae');
  ctx.restore();
}

function fringe(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ox: number,
  oy: number,
  left: number,
  right: number,
) {
  if (width <= 0 || height <= 0) return;
  clip(ctx, 0, 0, width, height);
  const { lawn, pick, bush, tree, blooms, rock, stream, path } = paint(ctx, 49321);
  // Paint only the outer strips visible around the garden itself.
  lawn(0, 0, width, oy);
  lawn(0, oy + 344, width, height - oy - 344);
  lawn(0, oy, ox + left, 344);
  lawn(ox + 640 + right, oy, width - (ox + 640 + right), 344);
  if (oy > 0 || oy + 344 < height) {
    ctx.save();
    ctx.translate(ox, oy);
    path(height - oy);
    ctx.translate(left, 0);
    stream(-oy, height - oy);
    ctx.restore();
  }
  for (let row = 0; row * 36 < height + 38; row++) {
    for (let i = 0; i * 40 < width + 26; i++) {
      const xx = i * 40 + (row % 2) * 18 + pick(13) - 8,
        yy = row * 36 + pick(10);
      const dx = xx - ox,
        dy = yy - oy;
      if (dx > left + 28 && dx < right + 621 && dy > 35 && dy < 338) continue;
      if (Math.abs(dx - left - 15) < 21 || (dy > 330 && Math.abs(dx - 320) < 36)) continue;
      if (dx < left && dy >= 165 && dy < 217) continue;
      if (pick(4) === 0) rock(xx + 14, yy - 7);
      if (pick(3) !== 0) bush(xx - 13, yy - 1);
      if (pick(5) !== 0) tree(xx, yy, [willow, maple, lime, maple, cherry][pick(5)]);
      else blooms(xx, yy, 10);
    }
  }
  ctx.restore();
}

// The garden is the expensive part of a repaint. Keep only the last geometry;
// seat changes, switching floors and decorating rooms do not change the trees.
let lastBackdrop: { key: string; canvas: OffscreenCanvas } | undefined;
export function backdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ox: number,
  oy: number,
  left: number,
  right: number,
) {
  const key = [width, height, ox, oy, left, right].join(',');
  if (lastBackdrop?.key === key) {
    ctx.drawImage(lastBackdrop.canvas, 0, 0);
    return;
  }
  fringe(ctx, width, height, ox, oy, left, right);
  ctx.save();
  ctx.translate(ox, oy);
  garden(ctx, left, right);
  ctx.restore();
  if (typeof OffscreenCanvas === 'function' && ctx.canvas) {
    const canvas = new OffscreenCanvas(width, height);
    const layer = canvas.getContext('2d');
    if (!layer) return;
    layer.drawImage(ctx.canvas, 0, 0);
    lastBackdrop = { key, canvas };
  }
}

// Rooftop planters overlooking the shared building's street.
export function rooftop(ctx: CanvasRenderingContext2D, y: number) {
  const { tree, bush, blooms, pick } = paint(ctx, 412);
  for (let x = 1; x < 680; x += 13) {
    bush(x, y + 14 + pick(6), x % 3 === 1 ? maple : willow);
    blooms(x - 4, y + 14, 3);
  }
  for (let x = -12; x < 680; x += 28) {
    tree(x, y + 49 + pick(14), [willow, maple, maple, cherry, lime][pick(5)]);
  }
  for (let x = -8; x < 680; x += 18) bush(x, y + 55 + pick(10), x % 3 === 1 ? lime : willow);
}
