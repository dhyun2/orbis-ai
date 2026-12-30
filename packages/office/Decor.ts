import type { PaintSurface } from './model.ts';
// Pixel coordinates are local to each sprite. A chamfer is a single pixel.
const ink = '#393853',
  shadow = '#63445b',
  wood = '#bc7154',
  honey = '#e59b64',
  maple = '#f8c887',
  light = '#ffe8ae',
  ivory = '#fff7de',
  slate = '#565575',
  glass = '#293553',
  cloud = '#bec6dc',
  mint = '#70dabe',
  pine = '#34776e',
  leaf = '#71b66b',
  lime = '#c6e777',
  gold = '#ffcd51',
  red = '#ff7e6a',
  blue = '#72bfff',
  lilac = '#ba9bff',
  rose = '#ff9cad';
const trims = [
  blue,
  red,
  mint,
  lilac,
  gold,
  rose,
  '#9add78',
  '#70dced',
  '#ffac49',
  '#ff8daf',
  '#89adff',
  '#ed7658',
];
const choose = (i: number) => trims[Math.abs(i || 0) % 12];
function painter(ctx: PaintSurface, x: number, y: number, width: number, height: number) {
  const ox = Math.round(x) - Math.floor(width / 2),
    oy = Math.round(y) - height;
  function r(u: number, v: number, w: number, h: number, color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(ox + u, oy + v, w, h);
  }
  function bevel(u: number, v: number, w: number, h: number, c: string) {
    r(u + 1, v, w - 2, h, c);
    r(u, v + 1, w, h - 2, c);
  }
  function pixels(u: number, v: number, rows: string[], palette: Record<string, string>) {
    rows.forEach((row, j) => {
      for (let k = 0; k < row.length; k++) if (palette[row[k]]) r(u + k, v + j, 1, 1, palette[row[k]]);
    });
  }
  return { r, bevel, pixels };
}

// Each workstation has a different document, tool or game running.
const screens = [
  ['..y..y..y.', '.yyyyyyyy.', '.ywwwwwwy.', '.yyyyyyyy.', '..........'],
  ['wwww......', 'aaawa.a.a.', '...wa...a.', 'aaawaaaaa.', 'wwww......'],
  ['a..a...ww.', '.aa...ww..', '..a..ww...', '...wwa....', '..w..aa...'],
  ['.......mm.', '....aa.mm.', '.yy.aa.mm.', '.yy.aa.mm.', 'wwwwwwwww.'],
  ['.wwwwwwww.', '.wmmmmmmw.', '.wyyyy..w.', '.wmmmmm.w.', '.wwwwwwww.'],
  ['.......yy.', '...w......', '..www..aa.', '.wwwwwaaaa', 'mmmmmmmmmm'],
  ['aaa.wwwwww', 'a.a.w....w', 'a.a.waaa.w', 'a.a.w..mmw', 'aaa.wwwwww'],
  ['aa..wwww..', '..mm...aa.', '..yyyyyyy.', '..mm..aaa.', 'aa..www...'],
  ['....a..y..', '..m.a.ay..', 'wwwwwwwwww', '..m.a.ay..', '....a..y..'],
  ['.....aaaa.', '..maaaaaw.', '.wmaaaaaw.', '..m.aaaaa.', '...y...aa.'],
  ['.......mm.', '......mm..', '.yy..mm...', '..yymm....', '...mm.....'],
  ['.www..mmm.', '.w.w..m.m.', '.wwwaammm.', '....aa....', '..yyyyyy..'],
];
export function desk(ctx: PaintSurface, x: number, y: number, i = 0, occupied = true, theme?: string) {
  const { r, bevel, pixels } = painter(ctx, x, y + 10, 42, 19);
  const n = Math.abs(i) % 12,
    accent = choose(n);
  // Pedestal drawers, knee space, side stiles and brass pulls.
  r(2, 10, 38, 6, ink);
  r(4, 12, 34, 3, shadow);
  r(6, 14, 29, 1, wood);
  for (const u of [2, 36]) {
    r(u, 12, 4, 7, ink);
    r(u + 1, 13, 2, 5, wood);
    r(u + 1, 14, 1, 3, honey);
  }
  const drawer = n % 2 ? 5 : 26;
  r(drawer, 12, 11, 6, ink);
  r(drawer + 1, 13, 9, 4, wood);
  r(drawer + 1, 14, 9, 2, honey);
  r(drawer + 4, 14, 3, 1, light);
  bevel(0, 4, 42, 10, ink);
  bevel(1, 5, 40, 8, wood);
  r(2, 5, 38, 7, maple);
  r(1, 6, 40, 5, maple);
  r(2, 5, 38, 1, light);
  r(2, 11, 38, 1, light);
  for (const [u, v, len] of [
    [3, 8, 5],
    [8, 10, 4],
    [27, 6, 7],
    [34, 10, 4],
  ] as const)
    r(u, v, len, 1, honey);
  if (theme === 'library') {
    // Two uneven stacks of folded paper, an inkstone and brush on a bamboo rest.
    for (const [a, b, shade] of [
      [4, 7, pine],
      [5, 5, wood],
      [4, 3, '#70649a'],
    ] as const) {
      r(a, b, 8, 3, ink);
      r(a + 1, b + 1, 6, 1, ivory);
      r(a, b, 7, 1, shade);
    }
    bevel(31, 7, 7, 4, shadow);
    r(32, 8, 4, 2, glass);
    r(32, 8, 2, 1, cloud);
    for (let k = 0; k < 6; k++) r(31 + k, 8 - k, 1, 2, k === 0 ? ink : wood);
    if (!occupied) return;
    bevel(13, 3, 17, 9, shadow);
    r(14, 4, 15, 7, light);
    for (const u of [14, 22]) {
      r(u, 3, 7, 7, ivory);
      for (const j of [4, 6, 8]) r(u + 1, j, 3 + ((u + j + n) % 3), 1, '#968375');
    }
    r(21, 3, 1, 8, honey);
    r(21, 9, 1, 3, red);
    return;
  }
  if (!occupied) return;
  const offset = [0, -2, 1, -1, 2, -2, 0, 1, 0, 2, -1, 1][n];
  const monitor = 14 + offset;
  r(monitor - 2, 8, 19, 3, shadow);
  r(monitor - 2, 8, 18, 2, slate);
  r(monitor + 5, 6, 4, 3, ink);
  r(monitor + 6, 7, 2, 1, cloud);
  bevel(monitor, 0, 14, 8, ink);
  r(monitor + 1, 1, 12, 5, glass);
  r(monitor + 2, 0, 9, 1, slate);
  r(monitor + 1, 6, 12, 1, slate);
  r(monitor + 11, 6, 1, 1, mint);
  pixels(monitor + 2, 1, screens[n], { a: accent, w: ivory, m: mint, y: gold });
  r(monitor, 9, 10, 2, cloud);
  r(monitor, 9, 10, 1, ivory);
  for (let k = 1; k < 10; k += 2) r(monitor + k, 9, 1, 1, cloud);
  r(monitor + 12, 9, 2, 2, ivory);
  r(monitor + 13, 9, 1, 1, cloud);
  const left = n % 2 === 0 ? 3 : 33,
    right = n % 2 === 0 ? 33 : 3;
  if ([0, 3, 7, 10].includes(n)) {
    pixels(
      left,
      2,
      ['..##..', '.g#gg.', '#llgg#', '.ggg#.', '..g#..', '.####.', '.waaw.', '..aa..', '..##..'],
      { '#': pine, g: leaf, l: lime, w: ivory, a: accent },
    );
  } else if ([2, 5, 8, 11].includes(n)) {
    pixels(left, 2, ['..#.#.', 'a.#.y.', '.aya#.', '.####.', '.wgg#.', '.wag#.', '.wag#.', '.####.'], {
      '#': ink,
      w: ivory,
      a: accent,
      y: gold,
      g: cloud,
    });
  } else {
    r(left, 8, 7, 3, shadow);
    r(left + 1, 9, 5, 1, light);
    r(left, 8, 7, 1, accent);
    r(left + 1, 6, 6, 2, wood);
    r(left + 1, 6, 5, 1, ivory);
    r(left, 5, 6, 1, slate);
  }
  if ([1, 5, 7, 9].includes(n)) {
    pixels(right, 3, ['.####.', '#yaay#', '#aawa#', '.####.', '..#...', '..#...', '.###..'], {
      '#': ink,
      y: gold,
      a: accent,
      w: ivory,
    });
  } else if ([3, 4, 6, 11].includes(n)) {
    r(right, 5, 6, 6, wood);
    r(right, 5, 6, 5, ivory);
    r(right, 5, 6, 1, accent);
    r(right + 1, 7, 4, 1, cloud);
    r(right + 1, 9, 3, 1, cloud);
    r(right + 5, 8, 1, 2, red);
  } else {
    pixels(right, 3, ['.w.w..', '..w...', '####..', '#bb###', '#ww#.#', '#wa###', '.##...'], {
      '#': shadow,
      w: ivory,
      b: wood,
      a: accent,
    });
  }
}

export function plant(ctx: PaintSurface, x: number, y: number, i = 0) {
  const { r, bevel, pixels } = painter(ctx, x, y, 13, 22);
  bevel(2, 14, 9, 8, ink);
  r(3, 15, 7, 6, choose(i));
  r(4, 17, 5, 4, ivory);
  r(4, 18, 1, 2, light);
  bevel(1, 13, 11, 4, ink);
  r(2, 14, 9, 2, wood);
  r(2, 15, 9, 1, maple);
  pixels(
    0,
    0,
    [
      '......##.....',
      '.....#lg#....',
      '..##.#lg#....',
      '.#lg##gg#.##.',
      '.#lgg#gs##lg#',
      '..#gggs##lgg#',
      '##.#sgs#ggs#.',
      '#lg##gs#ss#..',
      '#llgggs#.###.',
      '.#ggsgs##llg#',
      '..##sgs#gggg#',
      '..##.gsgss##.',
      '.#lg#gg##....',
      '..#gs#g#.....',
      '...#####.....',
    ],
    { '#': ink, l: lime, g: leaf, s: pine },
  );
  if (i % 3 === 1)
    for (const [u, v] of [
      [2, 7],
      [8, 3],
      [8, 10],
    ] as const) {
      bevel(u, v, 3, 3, rose);
      r(u + 1, v + 1, 1, 1, gold);
    }
}

export function shelf(ctx: PaintSurface, x: number, y: number, i = 0) {
  const { r, bevel } = painter(ctx, x, y, 29, 24);
  bevel(0, 0, 29, 24, ink);
  r(1, 1, 27, 21, wood);
  r(2, 3, 25, 18, shadow);
  r(1, 1, 27, 2, maple);
  r(2, 1, 25, 1, light);
  for (const u of [1, 27]) r(u, 4, 1, 16, honey);
  for (const v of [11, 20]) {
    r(1, v, 27, 2, wood);
    r(1, v, 27, 1, maple);
  }
  for (let j = 0; j < 2; j++) {
    const v = 11 + j * 9;
    const reverse = (i + j) % 2;
    const start = reverse ? 13 : 3;
    for (let k = 0; k < 5; k++) {
      const u = start + 3 * k,
        h = 4 + ((k * 2 + i + j) % 4);
      r(u, v - h, 2, h, choose(k * 3 + j + i));
      r(u, v - h + 1, 2, 1, ivory);
      r(u, v - 1, 2, 1, wood);
    }
    const u = reverse ? 3 : 19;
    if (j) {
      r(u, v - 5, 7, 5, honey);
      r(u, v - 5, 7, 1, light);
      r(u + 2, v - 3, 3, 1, shadow);
    } else {
      r(u, v - 6, 7, 6, wood);
      r(u + 1, v - 5, 5, 4, ivory);
      r(u + 1, v - 3, 5, 2, mint);
      r(u + 4, v - 5, 1, 1, gold);
    }
  }
  r(2, 22, 3, 1, shadow);
  r(24, 22, 3, 1, shadow);
}

export function sofa(ctx: PaintSurface, x: number, y: number, i = 0) {
  const { r, bevel } = painter(ctx, x, y, 38, 18);
  const tone = choose(i),
    shade = [pine, '#b75f69', '#7865a9', '#506194'][Math.abs(i) % 4];
  for (const u of [3, 32]) r(u, 14, 3, 4, ink);
  bevel(1, 0, 36, 16, ink);
  bevel(2, 1, 34, 14, shade);
  bevel(3, 1, 32, 6, tone);
  for (const u of [5, 19]) {
    r(u, 2, 13, 1, ivory);
    r(u + 6, 5, 1, 1, shade);
    r(u, 8, 13, 5, tone);
    r(u, 8, 13, 1, ivory);
    r(u, 13, 13, 1, shade);
  }
  for (const u of [0, 32]) {
    bevel(u, 6, 6, 10, ink);
    bevel(u + 1, 7, 4, 8, shade);
    r(u + 1, 7, 4, 4, tone);
    r(u + 2, 7, 2, 1, ivory);
  }
  const u = i % 2 ? 24 : 6;
  bevel(u, 4, 7, 7, shadow);
  bevel(u, 4, 7, 6, light);
  r(u + 2, 5, 3, 4, ivory);
  r(u + 3, 6, 1, 2, red);
}

export function vending(ctx: PaintSurface, x: number, y: number, i = 0) {
  const { r, bevel } = painter(ctx, x, y, 18, 30);
  bevel(0, 0, 18, 30, ink);
  bevel(1, 1, 16, 27, choose(i));
  r(2, 1, 14, 1, ivory);
  r(2, 3, 14, 14, ink);
  r(3, 4, 12, 12, slate);
  for (const v of [4, 10])
    for (let k = 0; k < 4; k++) {
      const u = 3 + k * 3;
      r(u, v + 1, 2, 4, choose(k * 3 + v + i));
      r(u, v, 1, 1, cloud);
      r(u, v + 2, 2, 1, ivory);
      r(u, v + 5, 3, 1, cloud);
    }
  r(3, 18, 6, 2, ivory);
  r(11, 18, 5, 4, ink);
  r(12, 19, 2, 1, mint);
  r(14, 20, 1, 1, red);
  bevel(3, 22, 11, 5, ink);
  r(4, 23, 9, 2, slate);
  r(2, 28, 14, 1, shadow);
}

export function board(ctx: PaintSurface, x: number, y: number, i = 0) {
  const { r, bevel } = painter(ctx, x, y, 30, 16);
  bevel(0, 0, 30, 16, ink);
  r(1, 1, 28, 13, honey);
  r(2, 2, 26, 11, i % 2 ? maple : ivory);
  for (let k = 0; k < 3; k++) {
    const u = 3 + k * 8,
      v = 3 + ((k + i) % 2);
    r(u + 1, v + 1, 6, 7, i % 2 ? wood : cloud);
    r(u, v, 6, 7, k === 1 ? light : ivory);
    r(u + 2, v, 2, 1, red);
    r(u + 1, v + 2, 4, 2, choose(k * 2 + i));
    r(u + 1, v + 5, 3, 1, slate);
  }
  r(1, 14, 28, 1, maple);
  r(21, 13, 5, 1, blue);
  r(9, 13, 4, 1, red);
}

export function arcade(ctx: PaintSurface, x: number, y: number, i = 0) {
  const { r, bevel, pixels } = painter(ctx, x, y, 18, 24);
  bevel(1, 0, 16, 24, ink);
  r(2, 1, 14, 21, choose(i));
  r(3, 2, 12, 2, ivory);
  r(2, 5, 14, 9, ink);
  r(3, 6, 12, 7, glass);
  pixels(5, 7, ['.a....a.', '..aaaa..', '.awaaaw.', 'aaaaaaaa', 'a.aaaa.a', '..a..a..'], {
    a: mint,
    w: ivory,
  });
  bevel(0, 13, 18, 5, ink);
  r(1, 14, 16, 2, slate);
  r(5, 13, 1, 3, ivory);
  r(4, 12, 3, 2, red);
  r(11, 14, 2, 1, gold);
  r(14, 14, 2, 1, red);
  r(5, 18, 8, 4, ink);
  r(7, 19, 4, 1, slate);
  r(8, 21, 2, 1, gold);
}

// A little pleated paper lamp and its pool of light.
export function lamp(ctx: PaintSurface, x: number, y: number) {
  const { r, bevel } = painter(ctx, x, y, 17, 29);
  bevel(-3, 23, 23, 8, '#ffffbe49');
  bevel(1, 25, 15, 5, '#ffedad80');
  bevel(3, 25, 11, 4, shadow);
  r(5, 25, 7, 2, honey);
  r(7, 10, 3, 16, ink);
  r(8, 11, 1, 15, maple);
  r(12, 10, 1, 7, shadow);
  r(12, 16, 2, 2, gold);
  bevel(6, 0, 5, 4, shadow);
  r(7, 1, 3, 1, light);
  for (let j = 0; j < 4; j++) {
    bevel(3 - j, 2 + j * 2, 11 + 2 * j, 6, shadow);
    r(4 - j, 3 + j * 2, 9 + 2 * j, 3, '#ffb348');
    r(5 - j, 3 + j * 2, 6 + j, 3, '#ffe073');
    r(7, 3 + j * 2, 2, 3, ivory);
  }
  r(1, 11, 15, 1, ivory);
  r(2, 12, 13, 1, light);
}

// A striped ginger cat curled up in a handwoven bed.
export function cat(ctx: PaintSurface, x: number, y: number) {
  const { r, bevel, pixels } = painter(ctx, x, y, 22, 18);
  bevel(1, 9, 20, 9, shadow);
  bevel(0, 9, 22, 7, ink);
  bevel(1, 10, 20, 5, '#e07378');
  r(3, 14, 16, 1, '#ffb187');
  for (let i = 3; i < 19; i += 3) r(i, 16, 1, 1, '#ed885e');
  pixels(
    0,
    0,
    [
      '...#.....#............',
      '..#o#...#o#...###.....',
      '..#ow###wo####ooo##...',
      '..#ooooooo#ototoooo#..',
      '.#wootootoo#totootwo#.',
      '.#wwoooooow#ooooowwo#.',
      '.#wwkkwwkkw#oowwwwwo#.',
      '.#wrwwwpwww#wwwwwotw#.',
      '..#wwwpwww#wwwooottw#.',
      '...##www##wwotttoww#..',
      '..#ww###ww#wwowwww#...',
      '...###############....',
    ],
    { '#': shadow, o: '#ffb84b', t: '#d27344', w: ivory, k: ink, r: rose, p: '#c96e5b' },
  );
  r(13, -4, 3, 1, shadow);
  r(14, -3, 1, 1, shadow);
  r(13, -2, 3, 1, shadow);
  r(18, -10, 5, 1, shadow);
  for (let i = 0; i < 3; i++) r(21 - i, -9 + i, 1, 1, shadow);
  r(18, -6, 5, 1, shadow);
}
