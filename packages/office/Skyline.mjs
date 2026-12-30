import { rooftop } from './Garden.mjs';
export function paintSkyline(ctx) {
  let seed = 6458;
  const pick = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((n * seed) / 4294967296);
  };
  const rect = (x, y, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  for (const [y, c] of [
    [0, '#a1d8ec'],
    [12, '#a9dfef'],
    [24, '#bce7f0'],
    [39, '#ccedef'],
    [47, '#d7f2ee'],
    [60, '#fbf0d8'],
  ])
    rect(0, y, 640, 512 - y, c);
  for (let x = -40; x < 670; x += 73 + pick(56)) {
    const y = 18 + pick(27);
    for (let i = 0; i < 9; i++) {
      const h = 2 + pick(9),
        u = x + pick(66);
      rect(u, y - h, 21, h, '#fff9e8');
      rect(u + 4, y - h - 2, 12, 2, '#fff9e8');
      rect(u - 3, y, 28, 1, '#eaf7ef');
    }
  }
  for (const [top, wall, shade, roof, glass] of [
    [33, '#b2d5e1', '#95bfce', '#cee3eb', '#d6e7ef'],
    [53, '#82afc4', '#6892b0', '#bbd3d6', '#a7cbd6'],
    [99, '#587592', '#475e7f', '#7e9ab0', '#84a2b7'],
  ]) {
    for (let x = -8; x < 660;) {
      const w = 15 + pick(35),
        y = top + pick(46);
      rect(x, y, w, 512, wall);
      rect(x + w - 6, y, 6, 512, shade);
      rect(x, y, w, 2, roof);
      rect(x + 6, y - 4, 8, 4, wall);
      if (pick(4) === 0) rect(x + 9, y - 12, 1, 9, shade);
      for (let j = y + 6; j < 512; j += 8)
        for (let i = x + 3; i < x + w - 8; i += 6) rect(i, j, 4, 5, pick(10) === 0 ? '#fee5b2' : glass);
      x += w + pick(6);
    }
  }
  for (let y = 400; y < 560; y += 43) rooftop(ctx, y);
}
