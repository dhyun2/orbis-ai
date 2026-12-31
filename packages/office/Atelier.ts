export { paintPlaza } from './PlazaArt.ts';
export { plazaPlan } from './PlazaPlan.ts';
import type { Slot } from './model.ts';
import type { Interior } from '@studio/contracts';
// Coordinates are in the native pixel grid. Render this static layer once per floor.
import { backdrop } from './Garden.ts';
import { desk, plant, shelf, sofa, vending, lamp, cat, arcade } from './Decor.ts';
import { floorPlan } from './Path.ts';
export { floorPlan };
import { roomDefaults } from '@studio/contracts';
import { scenery, trim } from './Windows.ts';

const ink = '#393853',
  chalk = '#fff5d9',
  edge = '#69485a';
const boards = {
  wood: ['#cb9170', '#ffe7ad', '#efbf89', '#f6cd96', '#f2c58e', '#f6d09c'],
  walnut: ['#744341', '#b06c50', '#9a5845', '#a4614b', '#925545', '#a36146'],
  birch: ['#cbaf94', '#fff4d7', '#ffe4bc', '#f6e3c1', '#f6dbb1', '#f7dfb9'],
};
const furniture = { plant, shelf, vending, lamp, cat, arcade };

// Tints retain enough separation between the trim, light wall and rug outline.
function palette(style: Interior) {
  if (!style.accent) return trim[style.theme];
  const channels = style.accent
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16));
  const tint = (amount: number, base: number) =>
    'rgb(' + channels.map((ch) => Math.round(ch * (1 - amount) + base * amount)).join(',') + ')';
  return [tint(0.19, 33), tint(0.28, 255), tint(0.64, 255), tint(0.52, 20)];
}

function painter(ctx: CanvasRenderingContext2D) {
  ctx.imageSmoothingEnabled = false;
  const b = (x: number, y: number, w: number, h: number, c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  const frame = (x: number, y: number, w: number, h: number, outer: string, inner: string) => {
    b(x + 1, y, w - 2, h, outer);
    b(x, y + 1, w, h - 2, outer);
    b(x + 1, y + 1, w - 2, h - 2, inner);
  };
  function wall(x: number, y: number, w: number, c: string[]) {
    b(x, y, w, 23, ink);
    b(x + 2, y + 2, w - 4, 20, '#986558');
    b(x + 2, y + 2, w - 4, 2, '#ffc376');
    b(x + 2, y + 5, w - 4, 15, c[2]);
    b(x + 2, y + 5, w - 4, 2, c[1]);
    for (let k = x + 3; k < x + w - 5; k += 6) b(k, y + 8, 1, 9, '#78435115');
    b(x + 2, y + 17, w - 4, 4, c[0]);
    b(x + 2, y + 17, w - 4, 1, c[1]);
    b(x + 2, y + 21, w - 4, 1, edge);
    b(x, y + 23, w, 4, '#49244320');
  }
  function window(x: number, y: number) {
    frame(x - 15, y, 31, 16, edge, '#fff6cd');
    b(x - 13, y + 2, 27, 12, '#85d5e4');
    b(x - 13, y + 2, 27, 2, '#4a9ebc');
    b(x - 13, y + 10, 27, 4, '#d3f1ee');
    b(x - 12, y + 8, 8, 3, '#f7ffeb');
    b(x - 10, y + 7, 4, 1, '#f7ffeb');
    b(x + 6, y + 5, 7, 2, '#fffde5');
    b(x + 8, y + 4, 4, 1, '#fffde5');
    for (let i = 0; i < 8; i++) {
      b(x + 3 - i, y + 3 + i, 2, 1, '#ffffff80');
      b(x + 11 - i, y + 3 + i, 1, 1, '#fff9');
    }
    b(x - 1, y + 1, 2, 14, '#fffbe3');
    b(x + 1, y + 2, 1, 12, '#977d7a');
    b(x - 14, y + 15, 29, 1, '#bc8270');
    b(x - 16, y + 16, 33, 1, edge);
    for (let i = 0; i < 12; i++) b(x - 13 - i, y + 17 + i, 26, 1, '#fffed929');
  }
  function floor(x: number, y: number, w: number, h: number, finish: Interior['floor'] = 'wood') {
    if (finish === 'tile') return tile(x, y, w, h);
    const tones = boards[finish];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    b(x, y, w, h, tones[0]);
    for (let j = 0; j < h; j += 6) {
      for (let k = -((j * 7) % 25); k < w; k += 25) {
        const v = Math.abs(k + j * 7) % 4;
        b(x + k, y + j, 24, 5, tones[2 + v]);
        b(x + k, y + j, 23, 1, tones[1]);
        b(x + k + v * 4, y + j + 3, 5, 1, '#9e5e461c');
      }
    }
    ctx.restore();
  }
  function tile(x: number, y: number, w: number, h: number) {
    b(x, y, w, h, '#ceac90');
    for (let j = 0; j < h; j += 10)
      for (let k = 0; k < w; k += 10) {
        const u = Math.min(9, w - k),
          v = Math.min(9, h - j);
        b(x + k, y + j, u, v, (j + k) % 20 ? '#f4dfb9' : '#fbeccf');
        b(x + k, y + j, u, 1, '#fff4db');
        if (k % 20 === 10 && j % 20 === 10 && k + 10 <= w && j + 10 <= h) {
          b(x + k - 1, y + j - 2, 1, 3, '#bc8469');
          b(x + k - 2, y + j - 1, 3, 1, '#bc8469');
        }
      }
  }
  function rug(x: number, y: number, w: number, h: number, c: string[]) {
    b(x - 1, y + 1, w + 2, h, '#97555355');
    for (let t = 2; t < h - 2; t += 3) {
      b(x - 2, y + t, 2, 2, chalk);
      b(x + w, y + t, 2, 2, chalk);
    }
    frame(x, y, w, h, c[3], c[1]);
    b(x + 2, y + 2, w - 4, h - 4, c[2]);
    b(x + 3, y + 3, w - 6, h - 6, c[0]);
    for (let i = 5; i < w - 4; i += 4) {
      b(x + i, y + 4, 2, 1, c[1]);
      b(x + i, y + h - 5, 2, 1, c[1]);
    }
    for (let i = 7; i < w - 4; i += 9)
      for (let j = 7; j < h - 5; j += 7) b(x + i, y + j, 2, 1, '#fff3');
  }
  function column(x: number, y: number, h: number) {
    b(x, y, 8, h, ink);
    b(x + 1, y + 1, 6, h - 3, '#996058');
    b(x + 2, y + 1, 4, h - 4, '#d08a64');
    b(x + 2, y + 1, 1, h - 4, '#ffc985');
    b(x + 8, y + 3, 3, h - 3, '#49204024');
    for (const j of [y, y + h - 9]) {
      frame(x - 1, j, 10, 9, ink, '#aa6653');
      b(x, j + 1, 8, 4, '#f2ae6f');
      b(x + 1, j + 1, 6, 1, '#ffdc91');
      b(x + 1, j + 5, 6, 1, edge);
    }
  }
  function light(x: number, y: number) {
    b(x - 1, y, 2, 4, ink);
    frame(x - 4, y + 3, 8, 5, edge, '#e08845');
    b(x - 6, y + 6, 12, 2, edge);
    b(x - 5, y + 6, 10, 1, '#ffca71');
    b(x - 3, y + 8, 6, 2, '#ffffb5');
    b(x - 1, y + 9, 2, 2, '#fff9d7');
  }
  function meeting() {
    floor(232, 46, 177, 97);
    rug(257, 65, 126, 53, trim.ocean);
    wall(236, 24, 169, trim.ocean);
    window(260, 30);
    window(380, 30);
    // Backlit presentation screen with an ascending chart.
    frame(296, 28, 48, 17, ink, '#5c6383');
    b(298, 30, 44, 12, '#274962');
    for (let i = 0; i < 6; i++)
      b(302 + i * 3, 40 - [3, 4, 2, 5, 6, 8][i], 2, [3, 4, 2, 5, 6, 8][i], '#8be3cc');
    for (let i = 0; i < 4; i++) b(326, 32 + 2 * i, 11 - i, 1, i === 0 ? '#ffbc77' : '#98c5d0');
    b(316, 44, 8, 1, '#eec985');
    plant(ctx, 249, 59, 2);
    plant(ctx, 391, 59, 3);
    for (const x of [282, 305, 328, 351]) {
      for (const y of [68, 99]) {
        frame(x - 6, y, 14, 13, ink, '#46667b');
        b(x - 4, y + 1, 10, 3, '#7dc3c7');
        b(x - 4, y + 7, 10, 4, '#67919c');
        b(x - 5, y + 10, 12, 2, '#31445e');
      }
    }
    frame(267, 80, 106, 26, ink, edge);
    frame(266, 76, 108, 26, edge, '#be7254');
    frame(266, 74, 108, 25, ink, '#f3ba71');
    b(268, 76, 104, 21, '#ffdc98');
    for (let i = 0; i < 4; i++) b(269, 78 + i * 5, 102, 1, '#f3c17f');
    b(270, 75, 100, 1, '#fff4c4');
    for (const x of [279, 302, 325, 348]) {
      b(x, 80, 9, 6, '#a86d56');
      b(x, 79, 9, 6, '#fffbda');
      b(x + 1, 81, 6, 1, '#82adbf');
      b(x + 1, 83, 4, 1, '#82adbf');
      b(x + 12, 82, 4, 3, edge);
      b(x + 12, 81, 4, 3, '#fff5e4');
      b(x + 13, 81, 2, 1, '#a86042');
    }
    frame(310, 89, 20, 8, ink, '#636481');
    b(312, 90, 16, 4, '#98c5d0');
    b(312, 95, 16, 1, '#dcf2e1');
    light(286, 27);
    light(354, 27);
  }
  function divider(x: number, y: number, w: number, c: string[]) {
    wall(x, y, w, c);
    for (let i = x + 3; i < x + w - 15; i += 15) {
      frame(i, y + 5, 15, 13, c[3], '#c3dfd6');
      b(i + 1, y + 6, 13, 2, '#86b7b5');
      for (let k = 0; k < 8; k++) b(i + 10 - k, y + 8 + k, 2, 1, '#f0ffffa0');
    }
  }

  function room({ x, y, index }: Slot, style: Interior, seats: Slot[], occupied: boolean[]) {
    const lower = y > 100;
    if (style.removed) {
      tile(x + 7, y, 178, lower ? 122 : 119);
      if (!lower) {
        wall(x, y, 193, trim.forest);
        for (const offset of [32, 96, 160]) window(x + offset, y + 6);
      }
      column(x, y, lower ? 129 : 119);
      column(x + 185, y, lower ? 129 : 119);
      return;
    }
    const c = palette(style);
    const h = lower ? 122 : 119;
    floor(x + 7, y + 22, 178, h - 22, style.floor);
    if (lower) {
      floor(x + 72, y + 2, 48, 20, style.floor);
      wall(x, y, 72, c);
      wall(x + 120, y, 73, c);
    } else {
      wall(x, y, 193, c);
    }
    scenery(ctx, x, y, style.theme);
    for (const { x: cx, y: cy, index: i } of seats) {
      if (style.rug) rug(cx - 27, cy - 16, 54, 30, c);
      desk(ctx, cx, cy, i, occupied[i], style.theme);
    }
    // Props stay entirely inside the column, including the wide bookcase.
    for (const [side, sign] of [
      [style.left, -1],
      [style.right, 1],
    ] as const) {
      if (side === 'empty') continue;
      const inset = side === 'shelf' ? 24 : side === 'plant' ? 15 : 20;
      const cx = x + 96 + sign * (96 - inset);
      b(cx - 7, y + 96, 16, 2, '#57374046');
      furniture[side](ctx, cx, y + 97, index);
    }
    column(x, y, lower ? 129 : 119);
    column(x + 185, y, lower ? 129 : 119);
  }
  return { b, frame, tile, rug, column, meeting, divider, room };
}

// Use the same room painter and dimensions for the live swatch and the floor.
export function paintRoomPreview(ctx: CanvasRenderingContext2D, style: Interior, isLower = false) {
  const { b, room } = painter(ctx);
  const { rooms, desks } = floorPlan();
  const slot = rooms[isLower ? 2 : 0];
  b(0, 0, 193, 129, '#fbeccf');
  ctx.save();
  ctx.translate(-slot.x, -slot.y);
  room(slot, style, desks.slice(3 * slot.index, 3 * slot.index + 3), []);
  ctx.restore();
}

export function paintAtelier(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ox: number,
  oy: number,
  occupied: boolean[],
  level = 0,
  plan = floorPlan(),
  rooms: Interior[] = [],
) {
  const { left, right } = plan;
  const extra = right - left;
  const { b, frame, tile, rug, column, meeting, divider, room } = painter(ctx);
  backdrop(ctx, width, height, ox, oy, left, right);
  ctx.save();
  ctx.translate(ox, oy);
  // Foundation, veranda and entrance.
  b(39 + left, 30, 566 + extra, 281, '#34445347');
  b(43 + left, 26, 557 + extra, 281, ink);
  b(43 + left, 294, 557 + extra, 10, edge);
  b(44 + left, 303, 553 + extra, 1, '#bf7453');
  tile(44 + left, 143, 552 + extra, 33);
  tile(232, 176, 178, 121);
  meeting();
  for (const slot of plan.rooms) {
    const r = slot.index;
    room(
      slot,
      rooms[r] ?? roomDefaults(r, level),
      plan.desks.filter((d) => Math.floor(d.index / 3) === r),
      occupied,
    );
  }
  for (const x of [40 + left, 592 + right]) column(x, 142, 34);
  for (const [x, w] of [
    [47 + left, 257 - left],
    [335, 257 + right],
  ] as const) {
    b(x, 296, w, 9, ink);
    b(x, 297, w, 5, '#93605e');
    b(x, 297, w, 2, '#edac73');
    for (let k = 3; k < w - 2; k += 12) b(x + k, 297, 1, 5, edge);
  }
  for (let i = 0; i < 3; i++) {
    b(301 - i * 2, 296 + i * 4, 38 + i * 4, 5, edge);
    b(301 - i * 2, 296 + i * 4, 38 + i * 4, 3, '#ffd291');
  }
  // Common lounge, coffee counter and arcade.
  divider(233, 174, 63, trim.forest);
  divider(344, 174, 64, trim.forest);
  vending(ctx, 252, 208, 0);
  arcade(ctx, 276, 206, 1);
  shelf(ctx, 372, 206, 0);
  plant(ctx, 389, 212, 0);
  for (const x of [272, 368]) {
    rug(x - 24, 231, 48, 39, x === 272 ? trim.sunset : trim.forest);
    sofa(ctx, x, 247, x === 272 ? 0 : 1);
    frame(x - 13, 253, 26, 11, edge, '#cb8c60');
    b(x - 12, 254, 24, 7, '#ffdb91');
    b(x - 6, 255, 8, 5, chalk);
    b(x - 5, 256, 5, 1, '#7cadb0');
    b(x + 6, 254, 4, 5, edge);
    b(x + 6, 253, 4, 4, chalk);
  }
  for (const x of [250, 390]) plant(ctx, x, 295, 2);
  for (const slot of plan.rooms) {
    if (slot.y > 100) continue;
    const x = slot.x + (slot.x < 320 ? 72 : 120);
    b(x - 3, 157, 7, 2, '#bd9767');
    b(x - 2, 156, 5, 4, '#fcdfa3');
    b(x - 1, 155, 3, 6, '#fcdfa3');
    b(x, 157, 1, 2, '#bf7c4e');
  }
  ctx.restore();
}
