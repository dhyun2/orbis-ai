import type { BoxPainter, Occupant, WorldPoint } from './model.ts';
// All coordinates are in the office's world space. The front of a prop is local +Z.
// Keeping the little inlaid details in the same box batch also keeps them shadowed.
export function furnishOffice({
  box,
  deskPositions,
  floorIndex = 0,
}: {
  box: BoxPainter;
  deskPositions: (WorldPoint & { index: number; role: Occupant })[];
  floorIndex?: number;
}) {
  const floor = Math.max(0, Math.trunc(floorIndex));
  const ink = '#50354c',
    walnut = '#854b43',
    oak = '#c4794b',
    honey = '#edaa63',
    birch = '#ffe1a8';
  const milk = '#fff7dc',
    brass = '#ffb43f',
    coral = '#ef5946',
    navy = '#294458',
    teal = '#21867b';
  const leaf = '#70bb56',
    moss = '#308666',
    lime = '#b7e261';
  const themes = [
    ['#e96249', '#a63848', '#63cbb1', '#257c78', '#ffebad'],
    ['#41ae9d', '#166c68', '#ffb365', '#b16048', '#fff0bb'],
    ['#a186d5', '#614778', '#9ed8e0', '#48789e', '#ffe0be'],
    ['#e888a7', '#ad4a69', '#bbd77b', '#6c9957', '#ffe8c0'],
    ['#649cdd', '#375583', '#f2876a', '#b7534a', '#ffde9f'],
  ];
  const [paint, shade, sea, deep, linen] = themes[floor % themes.length];
  const sides = [-1, 1];
  const quarter = Math.PI / 2;
  function local(x: number, y: number, z: number, rotation = 0, unit = 1): BoxPainter {
    const c = Math.cos(rotation) * unit,
      s = Math.sin(rotation) * unit;
    return (a, b, d, w, h, l, color, turn = 0) =>
      box(
        x + a * c + d * s,
        y + b * unit,
        z + d * c - a * s,
        w * unit,
        h * unit,
        l * unit,
        color,
        rotation + turn,
      );
  }

  function letter(b: BoxPainter, x: number, y: number, z: number, s = 1) {
    b(x, y, z, 1.18 * s, 0.8 * s, 0.12 * s, milk);
    for (const side of sides) {
      for (let i = 0; i < 3; i++)
        b(
          x + side * (0.47 - i * 0.17) * s,
          y + (0.27 - i * 0.12) * s,
          z + 0.08 * s,
          0.18 * s,
          0.1 * s,
          0.05 * s,
          coral,
        );
    }
    b(x, y - 0.05 * s, z + 0.1 * s, 0.2 * s, 0.2 * s, 0.07 * s, coral);
  }

  function crate(b: BoxPainter, x: number, y: number, z: number, s = 1, color = oak) {
    b(x, y + 0.36 * s, z, 1 * s, 0.72 * s, 0.81 * s, color);
    b(x, y + 0.72 * s, z, 1.035 * s, 0.08 * s, 0.84 * s, honey);
    b(x, y + 0.39 * s, z, 0.17 * s, 0.78 * s, 0.87 * s, linen);
    b(x, y + 0.78 * s, z, 1.01 * s, 0.05 * s, 0.14 * s, linen);
    b(x + 0.28 * s, y + 0.44 * s, z + 0.417 * s, 0.27 * s, 0.16 * s, 0.03 * s, milk);
    b(x + 0.29 * s, y + 0.44 * s, z + 0.44 * s, 0.15 * s, 0.04 * s, 0.02 * s, walnut);
  }

  function pot(b: BoxPainter, x: number, y: number, z: number, s = 1, glaze = paint) {
    b(x, y + 0.23 * s, z, 0.57 * s, 0.46 * s, 0.54 * s, glaze);
    b(x, y + 0.48 * s, z, 0.66 * s, 0.12 * s, 0.62 * s, milk);
    b(x, y + 0.56 * s, z, 0.54 * s, 0.06 * s, 0.51 * s, walnut);
    b(x, y + 0.83 * s, z, 0.12 * s, 0.59 * s, 0.12 * s, moss);
    for (const d of sides) {
      b(x + 0.19 * s * d, y + (0.82 + d * 0.08) * s, z, 0.31 * s, 0.17 * s, 0.23 * s, leaf);
      b(
        x + 0.39 * s * d,
        y + (0.96 + d * 0.08) * s,
        z,
        0.19 * s,
        0.3 * s,
        0.23 * s,
        d > 0 ? moss : lime,
      );
    }
    b(x, y + 1.25 * s, z - 0.09 * s, 0.24 * s, 0.38 * s, 0.21 * s, leaf);
    b(x - 0.09 * s, y + 1.44 * s, z - 0.09 * s, 0.2 * s, 0.15 * s, 0.22 * s, lime);
    b(x + 0.04 * s, y + 0.8 * s, z + 0.21 * s, 0.21 * s, 0.32 * s, 0.28 * s, moss);
  }

  function books(b: BoxPainter, x: number, y: number, z: number, n = 3, s = 1) {
    const colors = [teal, paint, brass, sea, coral];
    for (let i = 0; i < n; i++) {
      const dx = x + (i - (n - 1) / 2) * 0.255 * s,
        h = (0.76 + (((i + floor) * 3) % 5) * 0.08) * s;
      b(dx, y + h / 2, z, 0.246 * s, h, 0.52 * s, colors[i % colors.length]);
      b(dx, y + h * 0.75, z + 0.263 * s, 0.18 * s, 0.052 * s, 0.019 * s, milk);
    }
  }

  function fern(b: BoxPainter, x: number, y: number, z: number, n: number) {
    for (let i = 0; i < n; i++) {
      b(x, y - 0.18 * i, z, 0.07, 0.22, 0.085, moss);
      const side = i % 2 ? 1 : -1;
      b(x + side * 0.105, y - 0.18 * i, z + 0.058, 0.21, 0.16, 0.12, i % 3 === 1 ? lime : leaf);
    }
  }

  // A little songbird riding the mail and watching the arrivals.
  function chick(b: BoxPainter, x: number, y: number, z: number, s = 1) {
    b(x, y + 0.29 * s, z, 0.69 * s, 0.57 * s, 0.56 * s, linen);
    b(x, y + 0.57 * s, z, 0.55 * s, 0.19 * s, 0.51 * s, linen);
    b(x, y + 0.26 * s, z + 0.31 * s, 0.22 * s, 0.115 * s, 0.15 * s, '#ed8036');
    b(x - 0.03 * s, y + 0.71 * s, z, 0.13 * s, 0.14 * s, 0.11 * s, brass);
    for (const d of sides) {
      b(x + d * 0.17 * s, y + 0.42 * s, z + 0.29 * s, 0.083 * s, 0.12 * s, 0.045 * s, ink);
      b(x + d * 0.36 * s, y + 0.27 * s, z, 0.13 * s, 0.21 * s, 0.38 * s, brass);
    }
  }

  // Layered island edge and staggered planks, exactly level with the walk mesh.
  box(0, -0.56, 1, 39.5, 0.84, 21.62, walnut);
  box(0, -0.28, 1, 39.98, 0.28, 21.97, oak);
  box(0, -0.96, 1, 38.65, 0.23, 21.18, shade);
  box(0, -1.18, 1, 37.8, 0.28, 20.25, '#977467');
  box(0, -1.42, 1, 36.52, 0.22, 19.56, '#705361');
  const planks = ['#efbe91', '#f7cb9b', '#f0c092', '#f4c798', '#efb88a', '#f6c68e'];
  for (let row = 0; row < 22; row++) {
    for (let col = -1; col < 7; col++) {
      const a = -20 + col * 6 + ((row * 5) % 4) * 1.5;
      const left = Math.max(-20, a),
        right = Math.min(20, a + 6);
      if (right - left > 0.05)
        box(
          (left + right) / 2,
          -0.08,
          row - 9.5,
          right - left - 0.023,
          0.16,
          0.982,
          planks[(row * 11 + col + 7) % 6],
        );
    }
  }
  for (const side of sides) {
    box(19.88 * side, -0.15, 1, 0.25, 0.35, 22, oak);
    box(19.81 * side, -0.38, 1, 0.27, 0.16, 21.88, linen);
  }
  box(0, -0.22, 11.96, 40, 0.27, 0.14, honey);
  box(0, -0.54, 11.84, 39.72, 0.24, 0.19, paint);
  box(0, -0.79, 11.79, 39.52, 0.15, 0.17, linen);
  for (let i = -9; i <= 9; i++) {
    box(i * 2, -0.53, 12, 0.19, 0.52, 0.11, walnut);
    box(i * 2, -0.48, 12.08, 0.12, 0.12, 0.08, brass);
    if (i % 4 === 1 || i % 3 === -1) fern(box, i * 2 + 0.65, -0.17, 12.06, 4 + (Math.abs(i) % 3));
  }

  // A continuous woven path, with open crossings between the desk islands.
  const weave = ['#95cebd', '#efac86', '#b9bbd7', '#f0b2b0', '#a5c9de'][floor % 5];
  box(0, 0.011, 1.1, 2.7, 0.018, 17.8, weave);
  for (const side of sides) {
    box(1.21 * side, 0.024, 1.1, 0.065, 0.009, 17.8, milk);
    for (const z of [0, 10]) {
      box(9.67 * side, 0.012, z, 17, 0.02, 2.22, weave);
      for (const edge of sides) box(9.67 * side, 0.026, z + edge * 0.98, 17, 0.01, 0.055, milk);
      for (let i = 0; i < 10; i++)
        box(18.24 * side, 0.01, z + 0.218 * i - 0.98, 0.16, 0.02, 0.108, milk);
      for (let i = 0; i < 4; i++) {
        const x = (3.9 + 4.23 * i) * side;
        box(x, 0.032, z, 0.25, 0.012, 0.25, milk, Math.PI / 4);
      }
    }
  }
  for (let i = 0; i < 4; i++) box(0, 0.032, -2 - i * 1.51, 0.25, 0.012, 0.25, milk, Math.PI / 4);
  for (const z of [0, 10]) {
    box(0, 0.022, z, 2.72, 0.021, 2.22, weave);
    box(0, 0.038, z, 1.17, 0.01, 1.17, milk, Math.PI / 4);
    box(0, 0.046, z, 0.86, 0.006, 0.86, weave, Math.PI / 4);
    box(0, 0.053, z, 0.36, 0.006, 0.36, milk, Math.PI / 4);
  }

  function dome() {
    const b = local(0, 0, -9.73);
    b(0, 2.11, 0, 4.95, 4.22, 0.43, linen);
    // A layered gable, stepped arch and two recessed glazed doors.
    for (let i = 0; i < 5; i++) {
      b(0, 4.17 + i * 0.25, 0, 4.85 - i * 0.76, 0.28, 0.59, paint);
      b(0, 4.26 + i * 0.25, 0, 5.28 - i * 0.76, 0.12, 0.88, shade);
    }
    b(0, 4.18, 0.08, 5.53, 0.12, 0.98, honey);
    b(0, 1.56, 0.26, 3.94, 3.12, 0.3, walnut);
    b(0, 3.24, 0.26, 3.55, 0.45, 0.29, walnut);
    b(0, 3.52, 0.26, 2.89, 0.27, 0.29, walnut);
    b(0, 3.73, 0.26, 2.01, 0.23, 0.29, walnut);
    b(0, 3.9, 0.26, 1.29, 0.18, 0.29, walnut);
    b(0, 1.49, 0.42, 3.59, 2.98, 0.21, deep);
    b(0, 3.04, 0.42, 3.18, 0.38, 0.21, sea);
    b(0, 3.32, 0.42, 2.54, 0.25, 0.21, sea);
    b(0, 3.51, 0.42, 1.9, 0.18, 0.21, sea);
    b(0, 3.69, 0.42, 1.11, 0.19, 0.21, sea);
    for (const d of sides) {
      const dx = d * 0.84;
      b(d * 2.23, 1.95, 0.33, 0.31, 3.9, 0.39, oak);
      b(d * 2.23, 0.48, 0.36, 0.43, 0.87, 0.46, shade);
      b(d * 2.23, 0.91, 0.36, 0.48, 0.12, 0.5, honey);
      b(dx, 1.5, 0.54, 1.57, 2.92, 0.11, sea);
      b(dx, 0.68, 0.61, 1.27, 0.76, 0.08, deep);
      b(dx, 0.68, 0.66, 1.09, 0.58, 0.065, sea);
      b(dx, 2.23, 0.61, 1.26, 1.16, 0.077, deep);
      b(dx, 2.23, 0.65, 1.1, 1, 0.059, '#b0e6e5');
      b(dx - 0.31, 2.5, 0.687, 0.3, 0.24, 0.025, milk);
      b(dx, 2.23, 0.69, 0.071, 1, 0.06, deep);
      b(dx, 2.23, 0.69, 1.12, 0.073, 0.06, deep);
      b(d * 0.22, 1.38, 0.63, 0.14, 0.28, 0.09, walnut);
      b(d * 0.22, 1.42, 0.73, 0.21, 0.17, 0.17, brass);
      b(d * 0.82, 4.72, 0.48, 0.71, 0.18, 0.15, milk);
      b(d * 0.72, 4.54, 0.48, 0.55, 0.18, 0.15, linen);
      pot(b, d * 2.42, 0.02, 1.11, 1.02, sea);
    }
    letter(b, 0, 4.68, 0.56, 0.86);
    b(0, 0.065, 0.7, 3.63, 0.13, 0.33, oak);
    b(0, 0.024, 1.48, 3.41, 0.05, 1.11, shade);
    b(0, 0.055, 1.48, 3.1, 0.03, 0.96, paint);
    for (const side of sides) b(1.28 * side, 0.075, 1.48, 0.09, 0.02, 0.94, linen);
  }

  function lift() {
    const b = local(-16, 0, -9.63);
    b(0, 2.32, 0, 3.9, 4.64, 0.56, deep);
    b(0, 2.22, 0.32, 3.66, 4.44, 0.26, sea);
    b(0, 1.83, 0.46, 3.24, 3.66, 0.12, ink);
    b(0, 4.57, 0, 4.14, 0.2, 0.97, walnut);
    b(0, 4.72, 0, 4.24, 0.13, 1.07, honey);
    b(0, 4.02, 0.51, 1.47, 0.47, 0.13, ink);
    for (const d of sides) {
      b(0.78 * d, 1.77, 0.57, 1.51, 3.53, 0.13, '#dfdce3');
      b(1.4 * d, 1.77, 0.66, 0.18, 3.53, 0.044, '#bbb2c6');
      b(0.34 * d, 1.83, 0.66, 0.1, 0.76, 0.05, '#fff4dc');
      b(0.79 * d, 2.58, 0.66, 0.68, 0.77, 0.08, deep);
      b(0.79 * d, 2.58, 0.71, 0.52, 0.61, 0.065, '#a0d7e3');
      b(0.72 * d, 2.71, 0.75, 0.17, 0.14, 0.05, milk);
      const lit = (floor % 2 ? d > 0 : d < 0) ? '#82ffbe' : '#eaa065';
      b(0.32 * d, 4 - d * 0.031, 0.606, 0.36, 0.083, 0.05, lit);
      b(0.32 * d, 4 + d * 0.064, 0.606, 0.17, 0.091, 0.05, lit);
    }
    b(1.75, 1.87, 0.58, 0.24, 0.54, 0.12, ink);
    b(1.75, 2, 0.67, 0.11, 0.12, 0.09, brass);
    b(1.75, 1.78, 0.67, 0.11, 0.12, 0.09, coral);
    b(0, 0.045, 0.82, 3.39, 0.09, 0.61, walnut);
    b(0, 0.038, 1.58, 3, 0.074, 0.95, sea);
    b(0, 0.08, 1.58, 2.63, 0.02, 0.7, deep);
    fern(b, -1.63, 4.95, 0.59, 5);
    chick(b, 1.27, 4.8, 0.13, 0.8);
  }

  function panorama(start: number, end: number, panes: number) {
    const width = end - start,
      b = local((start + end) / 2, 0, -9.77);
    b(0, 0.55, 0, width, 1.1, 0.37, linen);
    b(0, 0.17, 0.05, width, 0.27, 0.46, oak);
    b(0, 1.02, 0.1, width, 0.16, 0.63, walnut);
    b(0, 1.18, 0.26, width + 0.08, 0.17, 0.95, honey);
    b(0, 4.7, 0, width, 0.35, 0.43, oak);
    b(0, 4.9, 0, width + 0.16, 0.12, 0.59, walnut);
    b(0, 4.53, 0.2, width, 0.13, 0.23, birch);
    b(0, 3.9, 0, width, 0.088, 0.16, birch);
    const w = width / panes;
    for (let i = 0; i <= panes; i++) {
      const x = -width / 2 + i * w;
      b(x, 2.38, 0, 0.23, 4.72, 0.39, walnut);
      b(x, 2.77, 0.22, 0.14, 3.42, 0.12, honey);
      if (i === panes) break;
      b(x + w / 2, 2.91, 0, 0.09, 3.31, 0.12, birch);
      b(x + w / 2, 0.62, 0.24, w - 0.53, 0.44, 0.1, '#df9767');
      b(x + w / 2, 0.62, 0.32, w - 0.66, 0.32, 0.07, birch);
      if (i % 2 === 0) {
        const a = x + w / 2;
        b(a, 4.04, 0.85, 0.057, 1.33, 0.057, walnut);
        b(a, 3.56, 0.85, 0.23, 0.18, 0.23, brass);
        b(a, 3.39, 0.85, 0.59, 0.21, 0.59, paint);
        b(a, 3.24, 0.85, 0.82, 0.12, 0.82, shade);
        b(a, 3.11, 0.85, 0.44, 0.18, 0.44, '#fff2a4');
      }
      // Bunting hangs in a shallow arc across the transoms.
      for (let j = 0; j < 4; j++) {
        const tx = x + ((j + 0.5) * w) / 4,
          ty = 4.66 - Math.sin((Math.PI * (j + 0.5)) / 4) * 0.55;
        b(tx, ty, 0.45, w / 4 + 0.02, 0.055, 0.06, walnut);
        b(tx, ty - 0.17, 0.47, 0.43, 0.31, 0.06, [paint, brass, sea, linen][(j + i) % 4]);
        b(tx, ty - 0.36, 0.47, 0.21, 0.14, 0.06, [paint, brass, sea, linen][(j + i) % 4]);
      }
      if (i % 2) books(b, x + 0.84, 1.27, 0.35, 4, 0.77);
      else pot(b, x + 0.57, 1.27, 0.36, 0.76, sea);
    }
  }
  dome();
  lift();
  panorama(-14.03, -2.49, 4);
  panorama(2.49, 19.78, 6);

  function bookcase(b: BoxPainter, rows = 3) {
    const h = rows * 1.02 + 0.18;
    b(0, h / 2, -0.42, 2.91, h, 0.15, walnut);
    for (const d of sides) b(1.39 * d, h / 2, 0, 0.15, h, 0.94, oak);
    for (let row = 0; row <= rows; row++) {
      const y = 0.16 + 1.02 * row;
      b(0, y - 0.08, 0, 3, 0.16, 1, row === rows ? honey : oak);
      if (row === rows) break;
      if (row === 1) {
        crate(b, -0.69, y, 0, 0.87, paint);
        crate(b, 0.55, y, 0.02, 0.99, honey);
      } else {
        books(b, -0.67, y, 0.08, 5, 0.79);
        books(b, 0.66, y, 0.07, 4, 0.76);
      }
    }
    pot(b, -0.88, h, 0.1, 0.82, linen);
    chick(b, 0.57, h, 0.2, 0.76);
  }

  function tree(x: number, z: number, blossom = false) {
    const b = local(x, 0, z);
    b(0, 0.48, 0, 1.06, 0.89, 1.05, '#dd815b');
    b(0, 0.84, 0, 1.21, 0.22, 1.21, linen);
    b(0, 0.97, 0, 1.04, 0.07, 1.04, walnut);
    b(0, 1.64, 0, 0.25, 1.45, 0.29, oak);
    for (const [i, y] of [2.19, 2.65, 3.04].entries()) {
      const offset = i === 1 ? 0.21 : i === 2 ? -0.12 : 0;
      b(
        offset,
        y,
        0,
        1.24 - i * 0.11,
        0.66,
        1.45 - i * 0.13,
        (blossom ? ['#d16a75', '#f1897b', '#ffc0a1'] : [moss, leaf, lime])[i],
      );
      b(-offset, y, 0.43, 1.08 - i * 0.18, 0.53, 1.12 - i * 0.17, blossom ? '#ffac96' : '#77ca62');
      b(-0.33 + offset, y + 0.28, 0.68, 0.18, 0.18, 0.25, blossom ? milk : brass);
      b(0.38 - offset, y + 0.14, 0.57, 0.21, 0.19, 0.24, blossom ? brass : coral);
    }
  }

  function cooler(b: BoxPainter) {
    b(0, 0.8, 0, 0.96, 1.6, 0.91, milk);
    b(0, 0.12, 0, 0.99, 0.18, 0.92, sea);
    b(0, 1.13, 0.465, 0.76, 0.63, 0.05, navy);
    b(0, 0.82, 0.53, 0.88, 0.076, 0.33, deep);
    b(0, 1.6, 0, 0.97, 0.16, 0.91, sea);
    b(0, 1.75, 0, 0.52, 0.21, 0.5, '#448fc5');
    b(0, 2.19, 0, 0.86, 0.78, 0.82, '#73cce3');
    b(0, 2.63, 0, 0.73, 0.13, 0.68, '#9be5ef');
    b(-0.23, 2.31, 0.42, 0.14, 0.33, 0.04, '#d1f6fb');
    for (const d of sides) b(d * 0.18, 1.35, 0.54, 0.16, 0.2, 0.14, d > 0 ? coral : '#77b0ee');
  }

  function couch(b: BoxPainter) {
    b(0, 0.38, 0, 3.46, 0.4, 1.26, deep);
    b(0, 0.93, -0.45, 3.46, 1.08, 0.42, sea);
    for (const d of sides) {
      b(1.44 * d, 0.17, 0, 0.23, 0.34, 0.84, walnut);
      b(1.66 * d, 0.73, 0.12, 0.31, 0.66, 1.12, sea);
      b(0.76 * d, 0.68, 0.19, 1.46, 0.23, 0.97, '#92dacc');
      b(0.76 * d, 1.2, -0.21, 1.42, 0.6, 0.2, '#7ac5b9');
      b(d * 1.12, 1, 0.21, 0.54, 0.49, 0.44, d < 0 ? linen : paint, d * 0.22);
    }
    // Tiny sleeping parcel inspector.
    b(0.1, 1, 0.28, 1.02, 0.4, 0.5, '#ffd6a0');
    b(-0.35, 1.18, 0.32, 0.56, 0.46, 0.54, milk);
    for (const d of sides) {
      b(-0.35 + d * 0.17, 1.47, 0.34, 0.16, 0.19, 0.24, coral);
      b(-0.35 + d * 0.13, 1.21, 0.61, 0.11, 0.04, 0.046, ink);
    }
    b(0.59, 1.21, 0.24, 0.17, 0.27, 0.17, coral);
    b(0.43, 1.29, 0.24, 0.28, 0.14, 0.17, coral);
  }

  function mailKiosk(b: BoxPainter) {
    b(0, 0.19, 0, 1.1, 0.37, 1, walnut);
    b(0, 0.53, 0, 0.78, 0.5, 0.85, shade);
    b(0, 1.34, 0, 1.2, 1.48, 1.03, coral);
    b(0, 2.1, 0, 1.39, 0.18, 1.16, shade);
    b(0, 2.28, 0, 1.12, 0.18, 1, '#ff8d61');
    b(0, 2.43, 0, 0.79, 0.15, 0.91, coral);
    b(0, 1.81, 0.53, 0.93, 0.25, 0.09, ink);
    b(0, 1.67, 0.57, 0.93, 0.07, 0.2, honey);
    letter(b, 0, 1.16, 0.56, 0.69);
    chick(b, -0.06, 2.51, 0, 0.83);
  }

  function sideboard(b: BoxPainter) {
    b(0, 0.51, 0, 2.42, 1, 1.01, oak);
    b(0, 1.05, 0, 2.57, 0.16, 1.12, birch);
    for (const side of sides) {
      b(0.57 * side, 0.57, 0.54, 1.04, 0.78, 0.066, linen);
      b(0.17 * side, 0.66, 0.6, 0.09, 0.18, 0.09, walnut);
    }
    b(-0.5, 1.21, 0, 0.93, 0.17, 0.74, ink);
    b(-0.5, 1.76, -0.23, 0.93, 1.01, 0.25, deep);
    b(-0.5, 2.17, 0, 0.93, 0.44, 0.77, sea);
    b(-0.5, 1.94, 0.14, 0.21, 0.21, 0.18, ink);
    b(-0.5, 1.47, 0.14, 0.36, 0.34, 0.3, paint);
    b(-0.22, 2.14, 0.4, 0.11, 0.12, 0.05, coral);
    pot(b, 0.63, 1.13, 0, 0.6, milk);
  }

  bookcase(local(-19.23, 0, -7.82, quarter, 0.95));
  cooler(local(-19.23, 0, -5.26, quarter));
  sideboard(local(-19.23, 0, -3.23, quarter));
  tree(-19.24, -0.81);
  couch(local(-19.23, 0, 3.42, quarter));
  const lamp = local(-19.17, 0, 7.23, quarter);
  lamp(0, 0.09, 0, 0.82, 0.16, 0.82, walnut);
  lamp(0, 1.08, 0, 0.108, 2.06, 0.1, brass);
  lamp(0, 2.24, 0, 1.07, 0.46, 1.05, linen);
  lamp(0, 2.59, 0, 0.76, 0.28, 0.77, '#ffc979');
  lamp(0, 2.03, 0, 1.15, 0.092, 1.1, brass);
  pot(lamp, 1.61, 0, 0, 1.14, milk);
  crate(lamp, 2.93, 0, 0, 1);
  crate(lamp, 2.87, 0.79, 0, 0.77, sea);
  tree(19.21, -7.65, true);
  bookcase(local(19.26, 0, -4.4, -quarter, 0.87), 2);
  mailKiosk(local(19.19, 0, -1.55, -quarter));
  crate(box, 19.24, 0.01, -0.03, 1.04);
  crate(box, 19.28, 0.01, 1.14, 0.92, sea);
  tree(19.22, 4.56);
  pot(box, 19.18, 0, 9.09, 1.28, paint);
  // A low guard rail along the sides only, so the front stays open.
  for (const d of sides) {
    box(d * 19.9, 0.69, 1, 0.14, 0.16, 21.91, oak);
    for (let n = -3; n <= 3; n++) box(d * 19.89, 0.36, 1 + n * 3, 0.15, 0.82, 0.16, walnut);
    fern(box, d * 19.15, 0, 11.98, 6);
  }
  // Post sorting cubbies under the panoramic windows.
  for (const [i, x] of [-11.52, -6.64, 5.66, 10.52, 15.23].entries()) {
    const b = local(x, 0, -8.7);
    b(0, 0.38, 0, 2.5, 0.76, 1, walnut);
    b(0, 0.84, 0, 2.65, 0.16, 1.1, honey);
    for (const d of [-1, 0, 1]) {
      b(d * 0.8, 0.41, 0.5, 0.72, 0.54, 0.12, (i + d) % 2 ? birch : sea);
      b(d * 0.8, 0.5, 0.58, 0.26, 0.086, 0.1, walnut);
    }
    if (i % 2 === 0) crate(b, -0.48, 0.92, 0.04, 0.72, paint);
    else books(b, -0.52, 0.92, 0, 4, 0.62);
    pot(b, 0.66, 0.92, 0.07, 0.68, milk);
  }

  function monitor(x: number, z: number, side: number, kind: number) {
    const b = local(x, 1.12, z, side * -0.18);
    b(0, 0.037, 0, 0.58, 0.072, 0.42, ink);
    b(0, 0.25, -0.04, 0.14, 0.41, 0.17, navy);
    b(0, 0.68, 0, 1.14, 0.83, 0.14, ink);
    b(0, 0.69, 0.081, 1, 0.67, 0.036, kind === 0 ? '#73cbea' : navy);
    b(0.41, 0.306, 0.077, 0.083, 0.042, 0.021, '#7ef7d2');
    if (kind === 0) {
      b(0.22, 0.83, 0.11, 0.19, 0.18, 0.04, '#ffdb6c');
      b(0, 0.46, 0.115, 1, 0.22, 0.05, '#67b98b');
      b(-0.19, 0.56, 0.13, 0.26, 0.34, 0.05, teal);
      b(-0.19, 0.74, 0.13, 0.14, 0.09, 0.05, teal);
    } else if (kind === 1) {
      for (let i = 0; i < 4; i++)
        b(
          -0.11 + (i % 2) * 0.1,
          0.88 - i * 0.125,
          0.114,
          [0.57, 0.46, 0.72, 0.42][i],
          0.066,
          0.04,
          [sea, brass, '#ffa081', milk][i],
        );
    } else if (kind === 2) {
      for (let i = 0; i < 7; i++)
        b(
          (i - 3) * 0.124,
          0.69,
          0.115,
          0.071,
          [0.13, 0.32, 0.19, 0.46, 0.29, 0.36, 0.1][i],
          0.04,
          i % 2 ? sea : '#8cf0be',
        );
    } else {
      b(0, 0.74, 0.13, 0.59, 0.15, 0.07, '#ff786e');
      for (const d of sides) b(d * 0.17, 0.85, 0.13, 0.23, 0.11, 0.07, '#ff786e');
      b(0, 0.61, 0.13, 0.37, 0.12, 0.07, '#ff786e');
      b(0, 0.506, 0.13, 0.16, 0.087, 0.07, '#ff786e');
    }
  }

  function sundries(b: BoxPainter, i: number, d: number) {
    const x = -1.31 * d;
    if (i % 6 === 0) pot(b, x, 1.125, 1.26, 0.63, milk);
    if (i % 6 === 1) {
      b(x, 1.25, 1.27, 0.36, 0.27, 0.33, paint);
      for (let k = 0; k < 3; k++)
        b(x + 0.09 * (k - 1), 1.53 - k * 0.042, 1.27, 0.06, 0.46, 0.063, [ink, brass, teal][k]);
      b(x + 0.04, 1.16, 1.74, 0.62, 0.07, 0.31, sea, -0.09);
    }
    if (i % 6 === 2) {
      b(x, 1.18, 1.32, 0.71, 0.11, 0.49, deep, 0.09);
      b(x, 1.28, 1.32, 0.59, 0.09, 0.43, linen, -0.04);
      b(x, 1.37, 1.32, 0.57, 0.08, 0.47, paint);
      b(x, 1.45, 1.32, 0.24, 0.24, 0.23, brass);
      b(x, 1.63, 1.32, 0.39, 0.12, 0.36, brass);
    }
    if (i % 6 === 3) {
      b(x, 1.18, 1.09, 0.42, 0.09, 0.39, deep);
      b(x, 1.49, 1.09, 0.061, 0.58, 0.065, brass);
      b(x + d * 0.14, 1.79, 1.09, 0.35, 0.061, 0.069, brass);
      b(x + d * 0.29, 1.75, 1.09, 0.26, 0.14, 0.26, sea);
      b(x + d * 0.29, 1.64, 1.09, 0.41, 0.135, 0.4, deep);
      b(x + d * 0.29, 1.55, 1.09, 0.19, 0.097, 0.19, milk);
      b(x, 1.15, 1.67, 0.55, 0.048, 0.42, milk, -0.12);
    }
    if (i % 6 === 4) chick(b, x, 1.125, 1.23, 0.72);
    if (i % 6 === 5) books(b, x, 1.125, 1.29, 4, 0.62);
    const mug = -d * 0.72;
    b(mug, 1.265, 1.66, 0.26, 0.28, 0.26, i % 2 ? milk : paint);
    b(mug, 1.414, 1.66, 0.18, 0.018, 0.18, walnut);
    b(mug - d * 0.15, 1.28, 1.66, 0.105, 0.132, 0.09, i % 2 ? milk : paint);
  }

  for (const { x, z, index, role } of deskPositions) {
    const b = local(x, 0, z);
    const [accent, rim, rug, edge, cloth] =
      themes[(index + floor + Math.floor(index / 6) * 2) % themes.length];
    // Woven rug, contrast border and short tassels.
    b(0, 0.012, 0.55, 4.35, 0.022, 3.92, edge);
    b(0, 0.027, 0.55, 4.18, 0.01, 3.73, cloth);
    b(0, 0.036, 0.55, 4.09, 0.008, 3.64, rug);
    for (const d of sides) {
      b(d * 1.94, 0.044, 0.55, 0.047, 0.009, 3.63, cloth);
      for (let j = 0; j < 6; j++) b(d * 2.21, 0.014, j * 0.64 - 1.02, 0.1, 0.019, 0.21, edge);
    }
    // Padded chair, low enough to keep the animal's ears in full view.
    b(0, 0.145, -0.21, 1.14, 0.09, 0.22, ink);
    b(0, 0.31, -0.21, 0.17, 0.45, 0.17, walnut);
    b(0, 0.52, -0.19, 1.36, 0.2, 1.14, rim);
    b(0, 0.65, -0.16, 1.29, 0.11, 1.03, accent);
    b(0, 1.14, -0.68, 1.38, 1.25, 0.19, rim);
    b(0, 1.27, -0.56, 1.29, 0.83, 0.18, accent);
    b(0, 1.75, -0.63, 1.11, 0.17, 0.21, accent);
    for (const d of sides) b(d * 0.56, 0.097, -0.21, 0.12, 0.1, 0.16, ink);

    // Desks always preserve the same footprint, including the rounded corner steps.
    const wood = index % 3 === 1 ? '#b56b4e' : oak;
    for (const d of sides) {
      for (const dz of [0.74, 1.83]) b(1.61 * d, 0.52, dz, 0.19, 0.95, 0.19, wood);
      b(1.61 * d, 0.165, 1.29, 0.23, 0.16, 1.33, walnut);
    }
    b(0, 0.79, 1.76, 3.34, 0.33, 0.16, wood);
    b(0, 0.92, 1.28, 3.61, 0.11, 1.42, walnut);
    b(0, 1.025, 1.28, 3.7, 0.19, 1.37, index % 3 === 2 ? honey : birch);
    for (const d of sides)
      b(0, 1.025, 1.28 + 0.7175 * d, 3.55, 0.19, 0.065, index % 3 === 2 ? honey : birch);
    const side = index % 2 ? -1 : 1;
    b(1.2 * side, 0.655, 1.12, 0.75, 0.49, 0.95, wood);
    for (let j = 0; j < 2; j++) {
      b(1.2 * side, 0.55 + j * 0.228, 1.61, 0.69, 0.2, 0.059, cloth);
      b(1.2 * side, 0.55 + j * 0.228, 1.65, 0.19, 0.052, 0.049, brass);
    }
    if (role) {
      const screens: Record<string, number> = {
        audio_director: 2,
        game_planner: 0,
        unity_engineer: 1,
        story_writer: 3,
      };
      monitor(x + side * 1.24, z + 1.35, side, screens[role.id] ?? index % 4);
      b(0, 1.138, 1.43, 1.09, 0.034, 0.56, deep);
      b(0, 1.176, 1.46, 0.94, 0.049, 0.35, ink);
      for (let k = 0; k < 3; k++)
        b(-0.028, 1.21, 1.35 + k * 0.106, 0.81 - k * 0.095, 0.019, 0.063, k === 2 ? sea : milk);
      b(0.7 * side, 1.17, 1.79, 0.16, 0.09, 0.25, milk);
      sundries(b, index, side);
    } else {
      b(-0.2, 1.142, 1.31, 0.91, 0.039, 0.66, milk, -0.12);
      b(-0.18, 1.175, 1.31, 0.48, 0.043, 0.09, accent, -0.12);
      crate(b, 1.24, 1.13, 1.21, 0.74);
      if (index % 2) pot(b, -1.32, 1.129, 1.08, 0.52, sea);
    }
  }
}

// A shared table folds out along the center aisle for live conversations.
export function conferenceTable(box: BoxPainter) {
  const center = -5.22;
  box(0, 0.047, center, 3.77, 0.026, 6.28, '#387872');
  box(0, 0.064, center, 3.55, 0.016, 6.06, '#61aaa0');
  box(0, 0.82, center, 1.48, 0.14, 5.16, '#8d4b3b');
  box(0, 0.928, center, 1.52, 0.112, 5.19, '#ffcd87');
  box(0, 0.995, center, 0.27, 0.028, 5.13, '#df8a56');
  for (const side of [-1, 1]) {
    box(0, 0.41, center + side * 1.83, 1.24, 0.79, 0.22, '#774447');
    for (const offset of [-2, 0, 2]) {
      box(side * 0.46, 1, center + offset, 0.35, 0.034, 0.52, '#fff7dc');
      for (const line of [-1, 0, 1])
        box(side * (0.42 + line * 0.069), 1.024, center + offset, 0.027, 0.016, 0.31, '#678595');
      box(
        side * 0.49,
        1.075,
        center + offset + 0.38,
        0.16,
        0.18,
        0.15,
        side > 0 ? '#d64c5d' : '#1c726a',
      );
    }
  }
  box(0, 1.09, center, 0.26, 0.17, 0.48, '#453356');
  box(0, 1.19, center, 0.13, 0.04, 0.21, '#88ffb5');
}
